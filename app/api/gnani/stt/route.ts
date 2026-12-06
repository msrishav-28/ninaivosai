export const runtime = 'nodejs'
export const maxDuration = 60
import { z } from 'zod'
import { SupportedLanguageSchema } from '@/lib/product-contracts'
import { route, gnani, ApiFailure } from '@/lib/server/api'
import { readMultipartForm, readWav } from '@/lib/server/audio-input'

const MAX_STT_MULTIPART_BYTES = 1_200_000

export const POST = route(async (req) => {
  const form = await readMultipartForm(
    req,
    MAX_STT_MULTIPART_BYTES,
    'Expected audio form data',
  )
  const lang = SupportedLanguageSchema.parse(form.get('lang'))
  if (form.get('consent') !== 'true')
    throw new ApiFailure(
      'INVALID_INPUT',
      'Voice processing consent is required',
      400,
    )
  const wav = await readWav(form.get('audio'))
  const upstream = new FormData()
  upstream.set('audio_file', wav.file)
  upstream.set('model', 'prisma-v3.0')
  upstream.set('language_code', lang)
  upstream.set('format', 'transcribe')
  const res = await gnani('/stt/v3', upstream)
  let data: {
    transcript: string
    confidence?: number
    truncated?: boolean
  }
  try {
    data = z
      .object({
        transcript: z.string(),
        confidence: z.number().min(0).max(1).optional(),
        truncated: z.boolean().optional(),
      })
      .parse(await res.json())
  } catch {
    throw new ApiFailure(
      'GNANI_UPSTREAM_ERROR',
      'Invalid transcription response',
      502,
    )
  }
  if (data.truncated)
    throw new ApiFailure(
      'GNANI_UPSTREAM_ERROR',
      'The transcription was incomplete. Please record a shorter answer; your original recording remains on this device.',
      502,
    )
  if (!data.transcript.trim())
    throw new ApiFailure(
      'STT_EMPTY',
      'No speech was recognized. Please record again.',
      422,
    )
  return Response.json({
    transcript: data.transcript.trim(),
    confidence: data.confidence ?? null,
    durationMs: wav.durationMs,
  })
})
