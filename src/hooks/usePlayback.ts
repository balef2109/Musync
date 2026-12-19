import { startTransition, useEffect, useEffectEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { advanceSession, retreatSession, setSessionShuffle, startSession, type PlaySession } from '../lib/playback'
import { shuffleItems } from '../lib/moods'
import { moveId, restoreIds } from '../lib/library'
import { findProblem, type PlaybackProblem } from '../lib/playbackProblem'
import { readStored, writeStored } from '../lib/storage'
import type { Track } from '../types'
import { useMediaSession } from './useMediaSession'

type Options = {
  storageKey: string; onStarted: (trackId: string) => void; onSkipped: (trackId: string) => void; onFailed: (track: Track, problem: PlaybackProblem, stopped: boolean) => void; onWorking: () => void
  /** The only songs that can play, such as the ones saved on the phone while offline. Null when every song can. */
  playable?: ReadonlySet<string> | null
  /** A song that can't play was chosen, or a list with none that can. */
  onUnplayable?: (track?: Track) => void
}
type Saved = { queue: string[]; selectedId: string; session: PlaySession | null }
const nothingLoaded = { trackId: '', hasSource: false, objectUrl: '' }
const nothingSaved: Saved = { queue: [], selectedId: '', session: null }
// A very long list would fill browser storage, so only the queue is remembered then.
const LONGEST_SAVED_LIST = 5000
// After this many failures in a row the cause is not one bad file, so stop instead of racing through the list.
const MOST_FAILURES = 3

export function usePlayback(tracks: Track[], { storageKey, onStarted, onSkipped, onFailed, onWorking, playable = null, onUnplayable = () => undefined }: Options) {
  const canPlay = (id: string) => !playable || playable.has(id)
  /** Lists play only the songs that can play. Says why when none of them can. */
  const playableOnly = (context: Track[]) => {
    const kept = context.filter(track => canPlay(track.id))
    if (context.length && !kept.length) onUnplayable()
    return kept
  }
  const [saved] = useState<Saved>(() => ({ ...nothingSaved, ...readStored<Partial<Saved>>(storageKey, {}) }))
  const audioRef = useRef<HTMLAudioElement>(null)
  const loadedRef = useRef(nothingLoaded)
  const countedTrackRef = useRef<string | null>(null)
  const failuresRef = useRef(0)
  const [failure, setFailure] = useState<{ trackId: string } | null>(null)
  const [selectedId, setSelectedId] = useState(saved.selectedId)
  const [session, setSession] = useState<PlaySession | null>(saved.session)
  const [queue, setQueue] = useState<string[]>(saved.queue)
  const [isPlaying, setIsPlaying] = useState(false)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState(false)
  const [progress, setProgress] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(0.75)
  const [audibleVolume, setAudibleVolume] = useState(0.75)

  const currentTrack: Track | undefined = tracks.find(track => track.id === selectedId) ?? tracks[0]
  const currentId = currentTrack?.id ?? ''
  const currentFile = currentTrack?.file
  const currentAudioUrl = currentTrack?.audioUrl

  useEffect(() => {
    writeStored(storageKey, { queue, selectedId, session: session && session.context.length <= LONGEST_SAVED_LIST ? session : null } satisfies Saved)
  }, [storageKey, queue, selectedId, session])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !currentId) return
    const hasSource = Boolean(currentFile || currentAudioUrl)
    const loaded = loadedRef.current
    // Editing a song replaces its file. Keep playing the copy that is already loaded.
    if (loaded.trackId === currentId && loaded.hasSource === hasSource && !audio.error) return
    audio.pause()
    if (loaded.objectUrl) URL.revokeObjectURL(loaded.objectUrl)
    const objectUrl = currentFile ? URL.createObjectURL(currentFile) : ''
    audio.src = objectUrl || currentAudioUrl || ''
    loadedRef.current = { trackId: currentId, hasSource, objectUrl }
    countedTrackRef.current = null
    startTransition(() => setProgress(0))
  }, [currentId, currentFile, currentAudioUrl])

  useEffect(() => {
    const audio = audioRef.current
    return () => {
      audio?.pause()
      if (loadedRef.current.objectUrl) URL.revokeObjectURL(loadedRef.current.objectUrl)
      loadedRef.current = nothingLoaded
    }
  }, [])

  const startAudio = () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.error) {
      // A song that failed has to load again, from where it stopped.
      const stoppedAt = audio.currentTime
      audio.load()
      audio.currentTime = stoppedAt
    }
    audio.play().catch((error: unknown) => {
      // Changing songs interrupts the previous one; that is not a playback failure. A song that cannot load is handled below.
      if (!audio.error && !(error instanceof DOMException && error.name === 'AbortError')) setIsPlaying(false)
    })
  }

  useEffect(() => {
    if (isPlaying) startAudio()
    else audioRef.current?.pause()
  }, [currentId, currentFile, currentAudioUrl, isPlaying])

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume
  }, [volume])

  const restart = () => {
    countedTrackRef.current = null
    if (audioRef.current) audioRef.current.currentTime = 0
    startAudio()
  }

  const switchTo = (trackId: string) => {
    if (trackId === currentId) restart()
    setSelectedId(trackId)
    setIsPlaying(true)
  }

  const toggle = () => {
    if (!currentTrack) return
    if (!canPlay(currentId) && !isPlaying) { onUnplayable(currentTrack); return }
    setSelectedId(currentId)
    setIsPlaying(playing => !playing)
  }

  /** Play a song as part of the list it was chosen from. Choosing the current song pauses or resumes it. */
  const playTrack = (track: Track, context: Track[]) => {
    if (!canPlay(track.id)) { onUnplayable(track); return }
    context = context.filter(item => canPlay(item.id))
    setSession(startSession(context.map(item => item.id), track.id, shuffle))
    if (track.id === currentId) toggle()
    else switchTo(track.id)
  }

  /** Play a whole list from its first song. */
  const playAll = (context: Track[]) => {
    context = playableOnly(context)
    if (!context.length) return
    setSession(startSession(context.map(item => item.id), context[0].id, shuffle))
    switchTo(context[0].id)
  }

  const shuffleAll = (context: Track[]) => {
    context = playableOnly(context)
    if (!context.length) return
    const ids = context.map(track => track.id)
    const firstId = shuffleItems(ids.filter(id => id !== currentId))[0] ?? ids[0]
    setShuffle(true)
    setSession(startSession(ids, firstId, true))
    switchTo(firstId)
  }

  // Next and previous step over songs that can't play.
  const libraryIds = () => new Set(tracks.flatMap(track => canPlay(track.id) ? [track.id] : []))
  const activeSession = () => session ?? startSession(tracks.map(track => track.id), currentId, shuffle)

  const next = (manual = false) => {
    if (!currentTrack) return
    if (manual && isPlaying) onSkipped(currentId)
    const available = libraryIds()
    const queuedIndex = queue.findIndex(id => available.has(id))
    if (queuedIndex >= 0) {
      setSession(activeSession())
      setQueue(queue.slice(queuedIndex + 1))
      switchTo(queue[queuedIndex])
      return
    }
    const advanced = advanceSession(activeSession(), available, shuffle)
    if (!advanced) return
    setSession(advanced)
    switchTo(advanced.cursorId)
  }

  const previous = () => {
    if (!currentTrack) return
    if (progress > 3 && audioRef.current) {
      audioRef.current.currentTime = 0
      return
    }
    const current = activeSession()
    // Going back from a queued song returns to the list it interrupted.
    if (current.cursorId !== currentId && libraryIds().has(current.cursorId)) { switchTo(current.cursorId); return }
    const retreated = retreatSession(current, libraryIds())
    if (!retreated) return
    setSession(retreated)
    switchTo(retreated.cursorId)
  }

  const settleFailure = useEffectEvent((trackId: string, problem: PlaybackProblem) => {
    // Nothing to say if the song was changed or paused meanwhile.
    if (!isPlaying || trackId !== currentId || !currentTrack || !audioRef.current?.error) return
    failuresRef.current += 1
    const stops = problem === 'unreachable' || problem === 'signedOut' || failuresRef.current >= MOST_FAILURES
    onFailed(currentTrack, problem, stops)
    if (!stops) { next(); return }
    failuresRef.current = 0
    setIsPlaying(false)
  })
  const failedUrl = useEffectEvent(() => loadedRef.current.objectUrl || currentAudioUrl)
  useEffect(() => {
    if (failure) void findProblem(failedUrl()).then(problem => settleFailure(failure.trackId, problem))
  }, [failure])

  const playQueued = (track: Track) => {
    if (!canPlay(track.id)) { onUnplayable(track); return }
    setSession(activeSession())
    setQueue(current => current.filter(id => id !== track.id))
    switchTo(track.id)
  }

  const toggleShuffle = () => {
    setShuffle(!shuffle)
    if (session) setSession(setSessionShuffle(session, !shuffle))
  }

  const seek = (seconds: number) => {
    if (audioRef.current) audioRef.current.currentTime = seconds
    setProgress(seconds)
  }

  const setVolume = (value: number) => {
    if (value > 0) setAudibleVolume(value)
    setVolumeState(value)
  }

  /** Forget deleted songs. Playback stops if the current song is one of them. */
  const removeFromPlayback = (ids: ReadonlySet<string>) => {
    setQueue(current => current.filter(id => !ids.has(id)))
    if (ids.has(currentId)) setIsPlaying(false)
  }

  const replaceTrackIds = (replace: (ids: string[]) => string[]) => {
    setQueue(replace)
    setSelectedId(id => replace([id])[0])
    setSession(current => current && { context: replace(current.context), order: replace(current.order), cursorId: replace([current.cursorId])[0] })
  }

  useMediaSession(audioRef, currentTrack, isPlaying, { next: () => next(true), previous, seek })

  const audioProps = {
    onPlay: () => setIsPlaying(true),
    onError: () => setFailure({ trackId: loadedRef.current.trackId }),
    // Counted once there is sound, so a song that fails is not counted as played.
    onPlaying: () => {
      failuresRef.current = 0
      onWorking()
      if (!currentId || countedTrackRef.current === currentId) return
      countedTrackRef.current = currentId
      onStarted(currentId)
    },
    // A phone call, unplugged headphones or the lock screen can pause the music too.
    // So does a song that fails, but that is settled on its own.
    onPause: () => { if (audioRef.current?.paused && !audioRef.current.ended && !audioRef.current.error) setIsPlaying(false) },
    onTimeUpdate: () => setProgress(audioRef.current?.currentTime ?? 0),
    onLoadedMetadata: () => setDuration(audioRef.current?.duration || 0),
    // Load the next song before this event ends, or a locked phone may not let it start.
    onEnded: () => { if (repeat) restart(); else flushSync(() => next()) },
  }

  return {
    audioRef, audioProps, currentTrack, currentId, isPlaying, shuffle, repeat, progress, duration, volume, queue,
    playTrack, playAll, shuffleAll, toggle, next, previous, playQueued, toggleShuffle, seek, setVolume, removeFromPlayback, replaceTrackIds,
    moveQueued: (trackId: string, targetId: string, placeAfter: boolean) => setQueue(current => moveId(current, trackId, targetId, placeAfter)),
    removeQueued: (ids: string[]) => setQueue(current => current.filter(id => !ids.includes(id))),
    restoreQueued: (before: string[], removed: string[]) => setQueue(current => restoreIds(current, before, removed)),
    toggleRepeat: () => setRepeat(current => !current),
    toggleMute: () => setVolume(volume === 0 ? audibleVolume : 0),
    playNext: (trackId: string) => setQueue(current => [trackId, ...current.filter(id => id !== trackId)]),
    enqueue: (trackIds: string[]) => setQueue(current => [...current, ...trackIds.filter(id => !current.includes(id))]),
  }
}

export type Player = Omit<ReturnType<typeof usePlayback>, 'audioRef' | 'audioProps'>
