// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { admitPaidRequest, paidRequest } from '../public-limits'
import { route, gnani } from '../api'

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('VERCEL', '1')
  vi.stubEnv('GNANI_API_KEY', 'test-provider-key')
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://test.upstash.io')
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test-quota-token')
  vi.stubEnv(
    'QUOTA_HASH_SECRET',
    'test-only-secret-at-least-thirty-two-characters',
  )
  vi.stubEnv('PUBLIC_REQUESTS_PER_IP_HOUR', '60')
  vi.stubEnv('PUBLIC_REQUESTS_PER_DAY', '500')
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})
const request = () =>
  new Request('https://example.com/api/gnani/tts', {
    method: 'POST',
    headers: { 'x-forwarded-for': '203.0.113.12' },
  })
const handler = route(async () => gnani('/tts', '{}', true))

test('production fails closed before provider calls when protection is missing', async () => {
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', '')
  const response = await handler(request())
  expect(response.status).toBe(503)
  expect(await response.json()).toMatchObject({ code: 'CONFIG_MISSING' })
  expect(fetch).not.toHaveBeenCalled()
})
test('reached quota returns a safe retry interval and never calls the provider', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({ result: [0, 123] }))
  const response = await handler(request())
  expect(response.status).toBe(429)
  expect(response.headers.get('retry-after')).toBe('123')
  expect(response.headers.get('cache-control')).toBe('private, no-store')
  expect(await response.json()).toMatchObject({ code: 'RATE_LIMITED' })
  expect(fetch).toHaveBeenCalledTimes(1)
})
test.each([
  new Response('private upstream failure', { status: 503 }),
  Response.json({ result: 'wrong' }),
])(
  'unavailable or malformed quota responses never bypass protection',
  async (failure) => {
    vi.mocked(fetch).mockResolvedValue(failure)
    const response = await handler(request())
    expect(response.status).toBe(503)
    expect(await response.text()).not.toContain('private upstream failure')
    expect(fetch).toHaveBeenCalledTimes(1)
  },
)
test('one admission per request uses hashed identifiers and atomic counters', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({ result: [1, 0] }))
  await paidRequest.run({ request: request(), admitted: false }, async () => {
    await admitPaidRequest()
    await admitPaidRequest()
  })
  expect(fetch).toHaveBeenCalledTimes(1)
  const [, options] = vi.mocked(fetch).mock.calls[0]
  const command = JSON.parse(String(options?.body))
  expect(command[0]).toBe('EVAL')
  expect(command[2]).toBe('2')
  expect(command[3]).toMatch(/ninaivosai:quota:ip:\d+:[a-f0-9]{64}$/)
  expect(command[4]).toMatch(/ninaivosai:quota:day:\d+$/)
  expect(command.slice(5, 7)).toEqual(['60', '500'])
  expect(String(options?.body)).not.toContain('203.0.113.12')
})
test('admitted requests can reach the provider', async () => {
  vi.mocked(fetch)
    .mockResolvedValueOnce(Response.json({ result: [1, 0] }))
    .mockResolvedValueOnce(new Response('wav'))
  const response = await handler(request())
  expect(response.status).toBe(200)
  expect(await response.text()).toBe('wav')
  expect(fetch).toHaveBeenCalledTimes(2)
})
test('untrusted hosting and missing connection information fail closed', async () => {
  vi.stubEnv('VERCEL', '')
  expect((await handler(request())).status).toBe(503)
  vi.stubEnv('VERCEL', '1')
  expect(
    (await handler(new Request('https://example.com/api/gnani/tts'))).status,
  ).toBe(503)
  expect(fetch).not.toHaveBeenCalled()
})
test('supports x-vercel-forwarded-for and multi-hop x-forwarded-for while rejecting invalid IPs', async () => {
  vi.mocked(fetch).mockImplementation(() =>
    Promise.resolve(Response.json({ result: [1, 0] })),
  )
  await paidRequest.run(
    {
      request: new Request('https://example.com/api/gnani/tts', {
        method: 'POST',
        headers: { 'x-vercel-forwarded-for': '198.51.100.7' },
      }),
      admitted: false,
    },
    () => admitPaidRequest(),
  )
  await paidRequest.run(
    {
      request: new Request('https://example.com/api/gnani/tts', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.7, 203.0.113.12' },
      }),
      admitted: false,
    },
    () => admitPaidRequest(),
  )
  expect(fetch).toHaveBeenCalledTimes(2)
  await expect(
    paidRequest.run(
      {
        request: new Request('https://example.com/api/gnani/tts', {
          method: 'POST',
          headers: { 'x-forwarded-for': 'not-an-ip, 203.0.113.12' },
        }),
        admitted: false,
      },
      () => admitPaidRequest(),
    ),
  ).rejects.toMatchObject({ status: 503 })
})
test('rejects invalid limit configuration, short secret, and invalid Upstash URLs', async () => {
  vi.stubEnv('PUBLIC_REQUESTS_PER_IP_HOUR', '0')
  expect((await handler(request())).status).toBe(503)
  vi.stubEnv('PUBLIC_REQUESTS_PER_IP_HOUR', '60')
  vi.stubEnv('QUOTA_HASH_SECRET', 'too-short')
  expect((await handler(request())).status).toBe(503)
  vi.stubEnv(
    'QUOTA_HASH_SECRET',
    'test-only-secret-at-least-thirty-two-characters',
  )
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://evil.example.com')
  expect((await handler(request())).status).toBe(503)
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://user:pass@test.upstash.io')
  expect((await handler(request())).status).toBe(503)
  expect(fetch).not.toHaveBeenCalled()
})
