// @vitest-environment node
import { afterEach, expect, test, vi } from 'vitest'
import { encodeFloat32ToWav16kHzMono } from '@/lib/audio/wav-encoder'
import { POST } from '../route'

function makeEmbeddingRequest({
  clipSeconds = 3,
  clipCount = 3,
  consent = true,
}: {
  clipSeconds?: number
  clipCount?: number
  consent?: boolean
} = {}) {
  const form = new FormData()
  for (let i = 0; i < clipCount; i++) {
    form.append(
      'audio',
      encodeFloat32ToWav16kHzMono(new Float32Array(16000 * clipSeconds)),
      `clip-${i}.wav`,
    )
  }
  if (consent) form.set('consent', 'true')
  return new Request('http://localhost/api/gnani/voice-clone/embedding', {
    method: 'POST',
    body: form,
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

test('requires three clips, consent, and 5-28s combined duration before calling Gnani', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  const fetchSpy = vi.fn()
  vi.stubGlobal('fetch', fetchSpy)

  expect((await POST(makeEmbeddingRequest({ consent: false }))).status).toBe(400)
  expect((await POST(makeEmbeddingRequest({ clipCount: 2 }))).status).toBe(400)
  expect((await POST(makeEmbeddingRequest({ clipSeconds: 1 }))).status).toBe(400) // 3s < 5s
  expect((await POST(makeEmbeddingRequest({ clipSeconds: 10 }))).status).toBe(400) // 30s > 28s
  expect(fetchSpy).not.toHaveBeenCalled()
})

test('concatenates 3 PCM clips under updated WAV header and accepts nested embedding response', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  const expected = {
    embedding: 'encoded-tensor',
    shape: [1, 768] as const,
    dtype: 'torch.bfloat16' as const,
  }
  const fetchSpy = vi.fn().mockResolvedValue(
    Response.json({
      data: { voice_clone_embedding: expected },
    }),
  )
  vi.stubGlobal('fetch', fetchSpy)

  const res = await POST(makeEmbeddingRequest({ clipSeconds: 3 }))
  expect(res.status).toBe(200)
  expect(res.headers.get('X-Request-Id')).toBeTruthy()
  expect(await res.json()).toEqual(expected)

  const sentForm = fetchSpy.mock.calls[0][1].body as FormData
  const sentFile = sentForm.get('audio_file') as File
  const sentBytes = new Uint8Array(await sentFile.arrayBuffer())
  const view = new DataView(sentBytes.buffer)
  const expectedPcmBytes = 3 * 16000 * 3 * 2
  expect(sentBytes.length).toBe(44 + expectedPcmBytes)
  expect(view.getUint32(4, true)).toBe(36 + expectedPcmBytes)
  expect(view.getUint32(40, true)).toBe(expectedPcmBytes)
})

test('rejects malformed upstream embedding payload with 502 GNANI_UPSTREAM_ERROR', async () => {
  vi.stubEnv('GNANI_API_KEY', 'secret')
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(Response.json({ shape: [1, 512] })),
  )
  const res = await POST(makeEmbeddingRequest({ clipSeconds: 3 }))
  expect(res.status).toBe(502)
  expect(await res.json()).toMatchObject({ code: 'GNANI_UPSTREAM_ERROR' })
})
