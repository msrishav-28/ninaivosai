import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { test, expect, vi, beforeEach, afterEach } from 'vitest'
import type { VADRecorderOptions } from '@/lib/audio/vad-recorder'

const mocks = vi.hoisted(() => ({
  recorder: vi.fn(),
  subscribe: vi.fn((_listener: (key: string | null) => void) => () => {}),
  saveAudio: vi.fn(),
  saveEmbedding: vi.fn(),
  getSession: vi.fn(),
  getAudio: vi.fn(),
  getBundle: vi.fn(),
  getCalibration: vi.fn(),
  saveCalibration: vi.fn(),
  getEmbedding: vi.fn(),
  saveSession: vi.fn(),
  saveBundle: vi.fn(),
}))
vi.mock('@/lib/audio/vad-recorder', () => ({
  startVADRecorder: mocks.recorder,
}))
vi.mock('@/lib/storage/local-draft-store', () => ({ draftStore: mocks }))
import { useHeirloomStudio } from '../useHeirloomStudio'
let root: Root,
  container: HTMLDivElement,
  studio: ReturnType<typeof useHeirloomStudio>
function Harness({ member = 'member' }: { member?: string }) {
  studio = useHeirloomStudio(member, 'childhood_roots')
  return null
}
beforeEach(async () => {
  mocks.subscribe.mockImplementation(() => () => {})
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', vi.fn())
  mocks.getAudio.mockResolvedValue(undefined)
  mocks.getEmbedding.mockResolvedValue(undefined)
  mocks.getSession.mockResolvedValue(undefined)
  const samples = Float32Array.from(
    { length: 128000 },
    (_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / 16000),
  )
  mocks.recorder.mockImplementation(
    async (options: VADRecorderOptions) => () => options.onSpeechEnd(samples),
  )
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => {
    root.render(<Harness />)
  })
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})
test('consent is checked before requesting microphone access', async () => {
  await act(async () => studio.onCalibrateVoice())
  expect(studio.state.error).toContain('consent')
  expect(mocks.recorder).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})
test('duplicate calibration actions cannot create two microphone sessions', async () => {
  studio.setConsent(true)
  let first: Promise<void> = Promise.resolve()
  await act(async () => {
    first = studio.onCalibrateVoice()
    await Promise.resolve()
    void studio.onCalibrateVoice()
  })
  expect(studio.state.inFlight).toBe(true)
  expect(mocks.recorder).toHaveBeenCalledTimes(1)
  await act(async () => {
    studio.stopRecording()
    await first
  })
  expect(studio.clipCount).toBe(1)
  expect(mocks.saveAudio).toHaveBeenCalledTimes(1)
  expect(studio.state.inFlight).toBe(false)
})
test('revoked consent cancels capture without sending voice data', async () => {
  studio.setConsent(true)
  let pending: Promise<void> = Promise.resolve()
  await act(async () => {
    pending = studio.onCalibrateVoice()
    await Promise.resolve()
  })
  await act(async () => {
    studio.setConsent(false)
    await pending
  })
  expect(studio.state.error).toContain('cancelled')
  expect(fetch).not.toHaveBeenCalled()
  expect(mocks.saveAudio).not.toHaveBeenCalled()
})
test('three PCM captures produce one embedding call and persist its validated shape', async () => {
  studio.setConsent(true)
  const embedding = {
    embedding: 'real-provider-result',
    shape: [1, 768],
    dtype: 'torch.bfloat16',
  }
  vi.mocked(fetch).mockResolvedValue(Response.json(embedding))
  for (let i = 0; i < 3; i++) {
    let pending: Promise<void> = Promise.resolve()
    await act(async () => {
      pending = studio.onCalibrateVoice()
      await Promise.resolve()
    })
    await act(async () => {
      studio.stopRecording()
      await pending
    })
  }
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(mocks.saveAudio).toHaveBeenCalledTimes(3)
  expect(mocks.saveEmbedding).toHaveBeenCalledWith('member', embedding)
  expect(studio.state.embedding).toEqual(embedding)
  expect(studio.clipCount).toBe(3)
})

test('saved calibration clips are restored and can retry embedding without recording again', async () => {
  const clip = new Blob(['saved recording'], { type: 'audio/wav' })
  mocks.getAudio.mockResolvedValue(clip)
  await act(async () => {
    root.render(<Harness member="restored" />)
  })
  expect(studio.clipCount).toBe(3)
  studio.setConsent(true)
  const embedding = {
    embedding: 'validated-result',
    shape: [1, 768],
    dtype: 'torch.bfloat16',
  }
  vi.mocked(fetch).mockResolvedValue(Response.json(embedding))
  await act(async () => studio.onCalibrateVoice())
  expect(mocks.recorder).not.toHaveBeenCalled()
  expect(mocks.saveEmbedding).toHaveBeenCalledWith('restored', embedding)
})

test('an unreadable saved draft cannot be silently replaced by a new session', async () => {
  mocks.getSession.mockRejectedValue(new Error('Storage unavailable'))
  await act(async () => {
    root.render(<Harness member="unreadable" />)
  })
  studio.setConsent(true)
  await act(async () => studio.startSession('en-IN', 'Family'))
  expect(studio.state.error).toContain('Reload before continuing')
  expect(mocks.saveSession).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})

test('a calibration completed in another mounted studio refreshes the saved voice without starting a microphone', async () => {
  const listener = mocks.subscribe.mock.calls[0][0] as (
    key: string | null,
  ) => void
  const embedding = {
    embedding: 'provider-result',
    shape: [1, 768],
    dtype: 'torch.bfloat16',
  }
  mocks.getEmbedding.mockResolvedValue(embedding)
  mocks.getCalibration.mockResolvedValue([
    new Blob(['saved-one']),
    new Blob(['saved-two']),
    new Blob(['saved-three']),
  ])
  await act(async () => listener('embedding:member'))
  expect(studio.state.embedding).toEqual(embedding)
  expect(studio.clipCount).toBe(3)
  expect(mocks.recorder).not.toHaveBeenCalled()
})

test('five recorded answers preserve originals and omit audio from reasoning and compilation', async () => {
  const audio = new Map<string, Blob>()
  mocks.saveAudio.mockImplementation(async (id, blob) => {
    audio.set(id, blob)
  })
  mocks.getAudio.mockImplementation(async (id) => audio.get(id))
  let sttFails = true
  vi.mocked(fetch).mockImplementation(async (path, options) => {
    if (path === '/api/gnani/stt') {
      expect(audio.size).toBeGreaterThan(0)
      if (sttFails) {
        sttFails = false
        return Response.json(
          {
            ok: false,
            code: 'GNANI_UPSTREAM_ERROR',
            message: 'Please retry the saved answer.',
          },
          { status: 502 },
        )
      }
      return Response.json({
        transcript: 'We used to tell stories in the garden.',
        confidence: null,
        durationMs: 8000,
      })
    }
    const input = JSON.parse(String(options?.body))
    for (const turn of input.turns) expect(turn.audioWavBase64).toBe('')
    if (path === '/api/interview/turn')
      return Response.json({
        nextQuestion: 'Who shared that memory with you?',
        distilledExcerpt: 'Stories in the garden.',
      })
    expect(input.turns).toHaveLength(5)
    return Response.json({
      title: 'Our garden',
      letter:
        'Dear family, keep the stories we shared in our garden close to your heart.',
      language: 'en-IN',
    })
  })
  studio.setConsent(true)
  await act(async () => studio.startSession('en-IN', 'Family'))
  for (let index = 0; index < 5; index++) {
    let pending = Promise.resolve()
    await act(async () => {
      pending = studio.onCompleteSpokenTurn()
      await Promise.resolve()
    })
    await act(async () => {
      studio.stopRecording()
      await pending
    })
    if (index === 0) {
      expect(studio.state.session?.turns).toHaveLength(0)
      expect(studio.state.error).toContain('retry')
      await act(async () => studio.onCompleteSpokenTurn(true))
      expect(mocks.recorder).toHaveBeenCalledTimes(1)
    }
    expect(studio.state.session?.turns).toHaveLength(index + 1)
  }
  await act(async () => studio.onGenerateHeirloomCapsule())
  expect(studio.state.error).toBeNull()
  expect(studio.state.compiledChapter?.title).toBe('Our garden')
  const bundle = mocks.saveBundle.mock.calls.at(-1)![0]
  expect(bundle.session.turns).toHaveLength(5)
  for (const turn of bundle.session.turns)
    expect(turn.audioWavBase64.length).toBeGreaterThan(1000)
})

test('a late transcription for another member cannot start reasoning or replace their session', async () => {
  let finish!: (response: Response) => void
  vi.mocked(fetch).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  studio.setConsent(true)
  await act(async () => studio.startSession('en-IN', 'Family'))
  let pending = Promise.resolve()
  await act(async () => {
    pending = studio.onCompleteSpokenTurn()
    await Promise.resolve()
  })
  await act(async () => {
    studio.stopRecording()
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  await act(async () => {
    root.render(<Harness member="another-member" />)
  })
  await act(async () => {
    finish(
      Response.json({
        transcript: 'An old answer',
        confidence: null,
        durationMs: 8000,
      }),
    )
    await pending
  })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(studio.state.session).toBeNull()
  expect(studio.state.error).toBeNull()
})

test('a voice audition cannot overwrite an existing letter narration', async () => {
  const embedding = {
    embedding: 'speaker',
    shape: [1, 768],
    dtype: 'torch.bfloat16',
  }
  mocks.getEmbedding.mockResolvedValue(embedding)
  await act(async () => {
    root.render(<Harness member="speaker" />)
  })
  const bundle = {
    session: { memberId: 'speaker' },
    chapter: {
      letter: 'The complete letter for our family.',
      language: 'en-IN',
    },
    clonedAudioWavBase64: 'existing-narration',
  }
  mocks.getBundle.mockResolvedValue(bundle)
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:audition'),
    revokeObjectURL: vi.fn(),
  })
  vi.mocked(fetch).mockResolvedValue({
    ok: true,
    blob: async () => new Blob(['wave audio']),
  } as Response)
  studio.setConsent(true)
  await act(async () =>
    studio.onSynthesize('A short unrelated voice audition.', 'en-IN'),
  )
  expect(studio.state.error).toBeNull()
  expect(studio.playbackUrl).toBe('blob:audition')
  expect(mocks.saveBundle).not.toHaveBeenCalled()
  await act(async () => studio.onSynthesize(bundle.chapter.letter, 'en-IN'))
  expect(mocks.saveBundle).toHaveBeenCalledWith(
    expect.objectContaining({ clonedAudioWavBase64: btoa('wave audio') }),
  )
})
