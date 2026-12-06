// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest'
import { POST } from '../route'

const validEmbedding = {
  embedding: 'tensor-base64',
  shape: [1, 768] as const,
  dtype: 'torch.bfloat16' as const,
}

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

test('requires consent: true and valid embedding shape', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  const fetchSpy = vi.fn()
  vi.stubGlobal('fetch', fetchSpy)

  const noConsent = await POST(
    new Request('http://localhost/api/gnani/voice-clone/synthesize', {
      method: 'POST',
      body: JSON.stringify({
        text: 'Hello Priya',
        lang: 'en-IN',
        embedding: validEmbedding,
        consent: false,
      }),
    }),
  )
  expect(noConsent.status).toBe(400)
  expect(fetchSpy).not.toHaveBeenCalled()
})

test('sends vachana-vc-v1 payload without catalog voice and streams validated WAV', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  const wav = validWav()
  const fetchSpy = vi.fn().mockResolvedValue(new Response(wav))
  vi.stubGlobal('fetch', fetchSpy)

  const res = await POST(
    new Request('http://localhost/api/gnani/voice-clone/synthesize', {
      method: 'POST',
      body: JSON.stringify({
        text: '₹500 for sweets',
        lang: 'en-IN',
        embedding: validEmbedding,
        consent: true,
      }),
    }),
  )
  expect(res.status).toBe(200)
  expect(res.headers.get('Content-Type')).toBe('audio/wav')
  expect(res.headers.get('X-Request-Id')).toBeTruthy()
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(wav)

  const sent = JSON.parse(String(fetchSpy.mock.calls[0][1].body))
  expect(sent.model).toBe('vachana-vc-v1')
  expect(sent.speaker_embedding).toEqual(validEmbedding)
  expect(sent.voice).toBeUndefined()
  expect(sent.language).toBeUndefined()
  expect(sent.text).toBe('rupees five hundred for sweets')
})
