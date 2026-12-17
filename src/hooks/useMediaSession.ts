import { useEffect, useEffectEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Track } from '../types'

type Controls = { next: () => void; previous: () => void; seek: (seconds: number) => void }

/** Show the current song on the lock screen, and answer its buttons, headphone buttons and media keys. */
export function useMediaSession(audioRef: RefObject<HTMLAudioElement | null>, track: Track | undefined, isPlaying: boolean, controls: Controls) {
  // Phones only let a locked page start the next song while the button press is being handled, so it has to load right away.
  const next = useEffectEvent(() => flushSync(controls.next))
  const previous = useEffectEvent(() => flushSync(controls.previous))
  const seek = useEffectEvent(controls.seek)
  const title = track?.title
  const artist = track?.artist
  const album = track?.album
  const cover = track?.cover

  useEffect(() => {
    // Without this, an iPhone's silent switch also silences the music.
    const audioSession = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
    if (audioSession) audioSession.type = 'playback'
  }, [])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    // Lock screens cannot show the SVG that stands in for a missing cover.
    const artwork = !cover || cover.endsWith('.svg') ? '/icon-512.png' : cover
    navigator.mediaSession.metadata = title === undefined ? null : new MediaMetadata({ title, artist, album, artwork: [{ src: new URL(artwork, location.href).href }] })
  }, [title, artist, album, cover])

  useEffect(() => {
    if ('mediaSession' in navigator) navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused'
  }, [isPlaying])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !('mediaSession' in navigator)) return
    const session = navigator.mediaSession
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', () => { audio.play().catch(() => undefined) }],
      ['pause', () => audio.pause()],
      ['nexttrack', () => next()],
      ['previoustrack', () => previous()],
      ['seekto', details => { if (details.seekTime !== undefined) seek(details.seekTime) }],
    ]
    const setHandler = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { session.setActionHandler(action, handler) } catch { /* This browser does not know the action. */ }
    }
    const showPosition = () => {
      const known = Number.isFinite(audio.duration) && audio.duration > 0
      try { session.setPositionState?.(known ? { duration: audio.duration, position: Math.min(audio.currentTime, audio.duration), playbackRate: audio.playbackRate } : undefined) } catch { /* The lock screen goes without a position. */ }
    }
    const events = ['loadedmetadata', 'durationchange', 'play', 'pause', 'seeked'] as const
    for (const [action, handler] of handlers) setHandler(action, handler)
    for (const event of events) audio.addEventListener(event, showPosition)
    return () => {
      for (const [action] of handlers) setHandler(action, null)
      for (const event of events) audio.removeEventListener(event, showPosition)
    }
  }, [audioRef])
}
