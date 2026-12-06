'use client'
import { useEffect, useRef, useState } from 'react'
import { audioBlob } from '@/lib/browser-api'

export function RecordedAudioPlayer({
  base64,
  sourceUrl,
  label,
}: { label: string } & (
  { base64: string; sourceUrl?: never } | { sourceUrl: string; base64?: never }
)) {
  const audio = useRef<HTMLAudioElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const element = audio.current
    return () => element?.pause()
  }, [url])
  useEffect(() => {
    setPlaying(false)
    setTime(0)
    setDuration(0)
    setError(null)
    let objectUrl: string | undefined
    try {
      if (base64 !== undefined)
        objectUrl = URL.createObjectURL(audioBlob(base64))
      setUrl(objectUrl ?? sourceUrl ?? null)
    } catch {
      setUrl(null)
      setError('This recording could not be read.')
    }
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [base64, sourceUrl])
  const clock = (seconds: number) =>
    `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
  async function toggle() {
    if (!audio.current) return
    if (!audio.current.paused) {
      audio.current.pause()
      return
    }
    try {
      await audio.current.play()
      setError(null)
    } catch {
      setPlaying(false)
      setError(
        'Playback could not start. Check this device’s audio settings and try again.',
      )
    }
  }
  return (
    <div className="mt-5 rounded-[12px] bg-[var(--card)] p-4 space-y-3">
      <p className="font-inter-ui text-sm">{label}</p>
      {url && (
        <audio
          ref={audio}
          src={url}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) =>
            setDuration(
              Number.isFinite(event.currentTarget.duration)
                ? event.currentTarget.duration
                : 0,
            )
          }
          onError={() => {
            setPlaying(false)
            setError('This recording is unavailable or damaged.')
          }}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!url}
          className="btn-ember-pill"
          onClick={() => void toggle()}
        >
          {playing ? 'Pause recording' : 'Play recording'}
        </button>
        <span className="font-inter-ui text-sm tabular-nums">
          {clock(time)} / {clock(duration)}
        </span>
      </div>
      <label className="block text-sm">
        Playback position
        <input
          className="audio-seek mt-2"
          type="range"
          min={0}
          max={duration || 0}
          step="0.1"
          value={time}
          disabled={!duration}
          onChange={(event) => {
            const value = Number(event.target.value)
            if (audio.current) audio.current.currentTime = value
            setTime(value)
          }}
        />
      </label>
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
