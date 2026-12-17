import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errorMessage, ServerError } from '../lib/server'
import { findChanges, type SyncChange, type Synced } from '../lib/sync'
import type { LibraryStatus, PersonalData, Playlist, Track } from '../types'

type Options = {
  enabled: boolean
  favorites: string[]
  playlists: Playlist[]
  onLibrary: (library: { tracks: Track[]; personal: PersonalData }) => void
  onError: (message: string) => void
  onSignedOut: () => void
}

const REFRESH_AFTER = 30_000

const send = (change: SyncChange) => change.type === 'favorite' ? api.setFavorite(change.id, change.favorite)
  : change.type === 'savePlaylist' ? api.savePlaylist(change.playlist)
  : api.deletePlaylist(change.id)

/** Loads the library from a Musync server and keeps favorites and playlists in step with it. */
export function useServerSync({ enabled, favorites, playlists, onLibrary, onError, onSignedOut }: Options) {
  const syncedRef = useRef<Synced | null>(null)
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  const activityRef = useRef({ pending: 0, changes: 0, loadedAt: 0 })
  const [status, setStatus] = useState<LibraryStatus | null>(null)

  const report = useCallback((error: unknown) => {
    if (error instanceof ServerError && error.status === 401) onSignedOut()
    else onError(errorMessage(error))
  }, [onError, onSignedOut])

  /** Fetch the latest library. Skipped if something changed here meanwhile, so nothing local is undone. */
  const refresh = useCallback(async () => {
    const activity = activityRef.current
    if (activity.pending) return
    const { changes } = activity
    const library = await api.library()
    if (activity.pending || activity.changes !== changes) return
    activity.loadedAt = Date.now()
    syncedRef.current = { favorites: library.personal.favorites, playlists: library.personal.playlists }
    onLibrary(library)
  }, [onLibrary])

  /** Run a change on the server, one at a time and in order. */
  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const activity = activityRef.current
    activity.pending += 1
    activity.changes += 1
    const result = queueRef.current.then(task).finally(() => { activity.pending -= 1 })
    queueRef.current = result.catch(() => undefined)
    return result
  }, [])

  useEffect(() => {
    const synced = syncedRef.current
    if (!enabled || !synced) return
    const changes = findChanges(synced, { favorites, playlists })
    if (!changes.length) return
    syncedRef.current = { favorites, playlists }
    enqueue(async () => { for (const change of changes) await send(change) }).catch(error => {
      report(error)
      // Show what the server really has instead of a change that was not saved.
      refresh().catch(() => undefined)
    })
  }, [enabled, favorites, playlists, enqueue, refresh, report])

  const checkStatus = useCallback(() => api.libraryStatus().then(setStatus).catch(report), [report])

  useEffect(() => {
    if (!enabled) return
    refresh().catch(report)
    void checkStatus()
    const refreshStale = () => {
      if (document.visibilityState !== 'visible' || Date.now() - activityRef.current.loadedAt < REFRESH_AFTER) return
      refresh().catch(error => { if (error instanceof ServerError && error.status === 401) onSignedOut() })
      void checkStatus()
    }
    document.addEventListener('visibilitychange', refreshStale)
    window.addEventListener('focus', refreshStale)
    return () => {
      document.removeEventListener('visibilitychange', refreshStale)
      window.removeEventListener('focus', refreshStale)
    }
  }, [enabled, refresh, checkStatus, report, onSignedOut])

  const scanning = status?.scanning ?? false
  const tagging = Boolean(status?.tagging.measuring || status?.tagging.findingGenres)
  useEffect(() => {
    if (!tagging || scanning) return
    let shown = -1
    let checks = 0
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      api.libraryStatus().then(async latest => {
        const done = !latest.tagging.measuring && !latest.tagging.findingGenres
        checks += 1
        // Reload the library now and then, and once more at the end, when new details have arrived.
        if (done || (checks % 6 === 0 && latest.tagging.tagged !== shown)) { shown = latest.tagging.tagged; await refresh().catch(() => undefined) }
        setStatus(latest)
      }).catch(() => undefined)
    }, 5000)
    return () => window.clearInterval(timer)
  }, [tagging, scanning, refresh])

  useEffect(() => {
    if (!scanning) return
    let checks = 0
    const timer = window.setInterval(() => {
      checks += 1
      // Show songs as they are found during a long first scan.
      if (checks % 5 === 0) refresh().catch(() => undefined)
      api.libraryStatus().then(async latest => {
        if (!latest.scanning) await refresh().catch(() => undefined)
        setStatus(latest)
      }).catch(() => undefined)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [scanning, refresh])

  return { status, checkStatus, refresh, enqueue, report }
}
