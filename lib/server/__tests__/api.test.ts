// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest'
import { z } from 'zod'
import { route, jsonInput, gnani, reasoning } from '../api'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

test('rejects cross-origin requests with 403 and X-Request-Id', async () => {
  const handler = route(async () => Response.json({ ok: true }))
  const res = await handler(
    new Request('https://example.com/api/gnani/tts', {
      method: 'POST',
      headers: { origin: 'https://attacker.example' },
    }),
  )
  expect(res.status).toBe(403)
  expect(res.headers.get('X-Request-Id')).toBeTruthy()
  expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  expect(await res.json()).toMatchObject({ code: 'INVALID_INPUT' })
})

test('logs structured JSON on unexpected 500 without leaking secrets or internals', async () => {
  const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  const handler = route(async () => {
    throw new Error('database connection secret=xyz')
  })
  const res = await handler(
    new Request('https://example.com/api/gnani/tts', {
      method: 'POST',
      headers: { 'x-request-id': 'req-trace-123' },
    }),
  )
  expect(res.status).toBe(500)
  expect(res.headers.get('X-Request-Id')).toBe('req-trace-123')
  const body = await res.text()
  expect(body).not.toContain('secret=xyz')
  expect(errSpy).toHaveBeenCalled()
  const logged = String(errSpy.mock.calls[0]?.[0] ?? '')
  expect(logged).toContain('req-trace-123')
  expect(logged).toContain('INTERNAL_ERROR')
  expect(logged).not.toContain('secret=xyz')
})

test('jsonInput rejects > 1.5MB UTF-8 byte payloads and oversized Content-Length with 413', async () => {
  const handler = route(async (req) => {
    await jsonInput(req, z.object({ text: z.string() }))
    return Response.json({ ok: true })
  })
  const multiByte = 'अ'.repeat(600_000) // 600k chars = 1.8 MB in UTF-8
  const res = await handler(
    new Request('https://example.com/api/gnani/tts', {
      method: 'POST',
      body: JSON.stringify({ text: multiByte }),
    }),
  )
  expect(res.status).toBe(413)
  const headerOversized = await handler(
    new Request('https://example.com/api/gnani/tts', {
      method: 'POST',
      headers: { 'content-length': '2000000' },
      body: '{}',
    }),
  )
  expect(headerOversized.status).toBe(413)
})

test('malformed provider base URLs fail cleanly as 503 CONFIG_MISSING and trailing slash is normalized', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  vi.stubEnv('GNANI_API_BASE_URL', 'not-a-valid-url')
  const gnaniHandler = route(async () => gnani('/tts', '{}', true))
  const gnaniRes = await gnaniHandler(
    new Request('https://example.com/api/gnani/tts', { method: 'POST' }),
  )
  expect(gnaniRes.status).toBe(503)
  expect(await gnaniRes.json()).toMatchObject({ code: 'CONFIG_MISSING' })

  vi.stubEnv('REASONING_API_KEY', 'secret')
  vi.stubEnv('REASONING_BASE_URL', 'not-a-valid-url')
  const reasoningHandler = route(async () =>
    Response.json(await reasoning({ hello: 'world' }, z.object({ ok: z.boolean() }), 'test')),
  )
  const badUrlRes = await reasoningHandler(
    new Request('https://example.com/api/interview/turn', { method: 'POST' }),
  )
  expect(badUrlRes.status).toBe(503)
  expect(await badUrlRes.json()).toMatchObject({ code: 'CONFIG_MISSING' })

  vi.stubEnv(
    'REASONING_BASE_URL',
    'https://generativelanguage.googleapis.com/v1beta/openai',
  )
  const fetchSpy = vi.fn().mockResolvedValue(
    Response.json({
      choices: [{ message: { content: '{"ok":true}' } }],
    }),
  )
  vi.stubGlobal('fetch', fetchSpy)
  const okRes = await reasoningHandler(
    new Request('https://example.com/api/interview/turn', { method: 'POST' }),
  )
  expect(okRes.status).toBe(200)
  expect(String(fetchSpy.mock.calls[0][0])).toBe(
    'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
  )
})
