// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest'
import { POST } from '../route'

function validWav(size = 44 + 8820) {
  const bytes = new Uint8Array(size)
  bytes.set(new TextEncoder().encode('RIFF'), 0)
  bytes.set(new TextEncoder().encode('WAVE'), 8)
  bytes.set(new TextEncoder().encode('fmt '), 12)
  bytes.set(new TextEncoder().encode('data'), 36)
  const view = new DataView(bytes.buffer)
  view.setUint32(4, size - 8, true)
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, 44100, true)
  view.setUint32(28, 88200, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  view.setUint32(40, size - 44, true)
  return bytes
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test('validates input before config check', async () => {
  vi.stubEnv('GNANI_API_KEY', '')
  const res = await POST(
    new Request('http://localhost/api/gnani/tts', {
      method: 'POST',
      body: JSON.stringify({ text: '   ', lang: 'en-IN' }),
    }),
  )
  expect(res.status).toBe(400)
  expect(await res.json()).toMatchObject({ code: 'INVALID_INPUT' })
})

test('normalizes text, selects timbre-v3.0 Avinash and speed 0.9 for hesitant tone, and streams WAV', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  const wav = validWav()
  const fetchSpy = vi.fn().mockResolvedValue(new Response(wav))
  vi.stubGlobal('fetch', fetchSpy)

  const res = await POST(
    new Request('http://localhost/api/gnani/tts', {
      method: 'POST',
      body: JSON.stringify({
        text: 'Dr. Rao called on 14/10/2026',
        lang: 'en-IN',
        tone: 'hesitant_vulnerable',
      }),
    }),
  )
  expect(res.status).toBe(200)
  expect(res.headers.get('Content-Type')).toBe('audio/wav')
  expect(res.headers.get('Cache-Control')).toBe('private, no-store')
  expect(res.headers.get('X-Request-Id')).toBeTruthy()
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(wav)

  const sent = JSON.parse(String(fetchSpy.mock.calls[0][1].body))
  expect(sent.model).toBe('timbre-v3.0')
  expect(sent.voice).toBe('Avinash')
  expect(sent.language).toBe('en-IN')
  expect(sent.speed).toBe(0.9)
  expect(sent.text).toBe('Doctor Rao called on fourteenth October twenty twenty-six')
})

test('invalid spoken date fails normalization as 400 INVALID_INPUT before upstream call', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  const fetchSpy = vi.fn()
  vi.stubGlobal('fetch', fetchSpy)
  const res = await POST(
    new Request('http://localhost/api/gnani/tts', {
      method: 'POST',
      body: JSON.stringify({ text: '31/02/2026', lang: 'en-IN' }),
    }),
  )
  expect(res.status).toBe(400)
  expect(await res.json()).toMatchObject({ code: 'INVALID_INPUT' })
  expect(fetchSpy).not.toHaveBeenCalled()
})
