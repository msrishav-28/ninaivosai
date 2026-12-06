import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { RecordedAudioPlayer } from '../recorded-audio-player'
import { encodeFloat32ToWav16kHzMono } from '@/lib/audio/wav-encoder'
import { blobBase64 } from '@/lib/browser-api'
let firstRecording = '',
  secondRecording = ''
let root: Root, container: HTMLDivElement
beforeEach(async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  firstRecording = await blobBase64(
    encodeFloat32ToWav16kHzMono(new Float32Array(16000)),
  )
  secondRecording = await blobBase64(
    encodeFloat32ToWav16kHzMono(new Float32Array(32000)),
  )
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('URL', {
    createObjectURL: vi.fn(() => 'blob:saved-audio'),
    revokeObjectURL: vi.fn(),
  })
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  await act(async () => root.unmount())
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
test('playback errors remain visible rather than reporting a simulated successful play', async () => {
  const play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValue(new Error('NotAllowedError'))
  await act(async () =>
    root.render(
      <RecordedAudioPlayer
        sourceUrl="blob:recorded"
        label="My original answer"
      />,
    ),
  )
  expect(play).not.toHaveBeenCalled()
  await act(async () => container.querySelector('button')!.click())
  expect(play).toHaveBeenCalledTimes(1)
  expect(container.querySelector('[role=alert]')?.textContent).toContain(
    'Playback could not start',
  )
  expect(container.querySelector('button')?.textContent).toBe('Play recording')
})
test('playback progress and seeking use the real audio element clock', async () => {
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (
    this: HTMLMediaElement,
  ) {
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  })
  await act(async () =>
    root.render(
      <RecordedAudioPlayer
        sourceUrl="blob:recorded"
        label="My original answer"
      />,
    ),
  )
  const audio = container.querySelector('audio')!
  Object.defineProperty(audio, 'duration', { value: 20 })
  await act(async () => {
    audio.dispatchEvent(new Event('loadedmetadata'))
    container.querySelector('button')!.click()
  })
  expect(container.querySelector('button')?.textContent).toBe('Pause recording')
  await act(async () => {
    audio.currentTime = 7
    audio.dispatchEvent(new Event('timeupdate'))
  })
  expect(container.textContent).toContain('0:07 / 0:20')
  const range = container.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )!.set!.call(range, '12')
    range.dispatchEvent(new Event('input', { bubbles: true }))
    range.dispatchEvent(new Event('change', { bubbles: true }))
  })
  expect(audio.currentTime).toBe(12)
})
test('changing an owned recording revokes its URL and resets playback position', async () => {
  await act(async () =>
    root.render(
      <RecordedAudioPlayer base64={firstRecording} label="First answer" />,
    ),
  )
  const audio = container.querySelector('audio')!
  await act(async () => {
    audio.currentTime = 9
    audio.dispatchEvent(new Event('timeupdate'))
  })
  await act(async () =>
    root.render(
      <RecordedAudioPlayer base64={secondRecording} label="Second answer" />,
    ),
  )
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:saved-audio')
  expect(container.textContent).toContain('0:00 / 0:00')
})
