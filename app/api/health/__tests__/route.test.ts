// @vitest-environment node
import { test, expect, vi, afterEach } from 'vitest'
import { GET } from '../route'
afterEach(() => vi.unstubAllEnvs())
test('reports configuration without upstream calls or secrets', async () => {
  vi.stubEnv('GNANI_API_KEY', 'private-key')
  vi.stubEnv('REASONING_API_KEY', '')
  const spy = vi.spyOn(globalThis, 'fetch')
  const res = GET()
  expect(res.status).toBe(200)
  expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  expect(res.headers.get('X-Request-Id')).toBeTruthy()
  const text = await res.text()
  expect(text).not.toContain('private-key')
  const body = JSON.parse(text)
  expect(body).toMatchObject({
    ok: true,
    gnaniConfigured: true,
    geminiConfigured: false,
    publicLimitsConfigured: false,
  })
  expect(Number.isFinite(Date.parse(body.timestamp))).toBe(true)
  expect(spy).not.toHaveBeenCalled()
  spy.mockRestore()
})
test('reports publicLimitsConfigured false when Upstash URL or quota bounds are invalid', async () => {
  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://not-upstash.example.com')
  vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'token')
  vi.stubEnv('QUOTA_HASH_SECRET', 'a'.repeat(32))
  expect(await GET().json()).toMatchObject({ publicLimitsConfigured: false })

  vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://valid.upstash.io')
  vi.stubEnv('PUBLIC_REQUESTS_PER_DAY', '0')
  expect(await GET().json()).toMatchObject({ publicLimitsConfigured: false })

  vi.stubEnv('PUBLIC_REQUESTS_PER_DAY', '500')
  expect(await GET().json()).toMatchObject({ publicLimitsConfigured: true })
})
