// @vitest-environment node
import { expect, test } from 'vitest'
import { encodeFloat32ToWav16kHzMono } from '@/lib/audio/wav-encoder'
import { readWav, readMultipartForm } from '../audio-input'

test('accepts valid 16kHz mono 16-bit PCM WAV', async () => {
  const blob = encodeFloat32ToWav16kHzMono(new Float32Array(16000))
  const file = new File([blob], 'speech.wav', { type: 'audio/wav' })
  const wav = await readWav(file)
  expect(wav.durationMs).toBe(1000)
  expect(wav.pcm.length).toBe(32000)
})

test('rejects invalid byteRate or blockAlign even when sampleRate and channels match', async () => {
  const blob = encodeFloat32ToWav16kHzMono(new Float32Array(1600))
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  view.setUint32(28, 64000, true) // corrupt byteRate
  await expect(
    readWav(new File([bytes], 'bad-byterate.wav', { type: 'audio/wav' })),
  ).rejects.toMatchObject({ code: 'INVALID_INPUT', status: 400 })

  const bytes2 = new Uint8Array(await blob.arrayBuffer())
  new DataView(bytes2.buffer).setUint16(32, 4, true) // corrupt blockAlign
  await expect(
    readWav(new File([bytes2], 'bad-align.wav', { type: 'audio/wav' })),
  ).rejects.toMatchObject({ code: 'INVALID_INPUT', status: 400 })
})

test('rejects wrong WAV format, rate, channels, bit depth, and size bounds', async () => {
  await expect(readWav(null)).rejects.toMatchObject({ status: 400 })
  await expect(readWav('string')).rejects.toMatchObject({ status: 400 })
  await expect(readWav(new File([new Uint8Array(45)], 'short.wav'))).rejects.toMatchObject({
    status: 400,
  })
  const blob = encodeFloat32ToWav16kHzMono(new Float32Array(1600))
  const badRate = new Uint8Array(await blob.arrayBuffer())
  new DataView(badRate.buffer).setUint32(24, 44100, true)
  await expect(readWav(new File([badRate], '44k.wav'))).rejects.toMatchObject({ status: 400 })
})

test('readMultipartForm enforces byte limit before parsing oversized uploads', async () => {
  const oversized = new Request('http://localhost/api/gnani/stt', {
    method: 'POST',
    headers: {
      'content-type': 'multipart/form-data; boundary=---abc',
      'content-length': '2000000',
    },
    body: '---abc--',
  })
  await expect(
    readMultipartForm(oversized, 1_200_000, 'Expected audio form data'),
  ).rejects.toMatchObject({ code: 'INVALID_INPUT', status: 413 })
})
