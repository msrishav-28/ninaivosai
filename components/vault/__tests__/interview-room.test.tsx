import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { withVoiceFlight } from '@/lib/browser-api'
const studio = vi.hoisted(() => ({
  state: {
    inFlight: true,
    compiledChapter: null,
    session: {
      id: 'member:childhood_roots',
      question: 'Which memory would you like to keep?',
      lang: 'en-IN',
      turns: [],
    },
  },
  pcm: new Float32Array(),
  telemetry: null,
  recording: false,
  setConsent: vi.fn(),
}))
vi.mock('@/hooks/useHeirloomStudio', () => ({
  useHeirloomStudio: () => studio,
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))
import { InterviewRoom } from '../interview-room'
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('interviewer speech waits for the turn flight to finish and does not replay the same question', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  )
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue({ ok: true, blob: async () => new Blob(['wave']) }),
  )
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:question'),
    revokeObjectURL: vi.fn(),
  })
  const container = document.createElement('div'),
    root = createRoot(container)
  document.body.append(container)
  const render = () =>
    root.render(<InterviewRoom memberId="member" mode="childhood_roots" />)
  try {
    await act(async () => render())
    await act(async () => {
      const checkbox = container.querySelector<HTMLInputElement>(
        'input[type=checkbox]',
      )!
      checkbox.click()
    })
    expect(fetch).not.toHaveBeenCalled()
    await withVoiceFlight(async () => {
      expect(fetch).not.toHaveBeenCalled()
    })
    studio.state = { ...studio.state, inFlight: false }
    await act(async () => render())
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(container.querySelector('audio')?.getAttribute('src')).toBe(
      'blob:question',
    )
    studio.state = { ...studio.state, inFlight: true }
    await act(async () => render())
    studio.state = { ...studio.state, inFlight: false }
    await act(async () => render())
    expect(fetch).toHaveBeenCalledTimes(1)
  } finally {
    await act(async () => root.unmount())
    container.remove()
  }
})
