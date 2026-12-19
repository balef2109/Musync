import { useEffect, useMemo, useState } from 'react'
import { downloadsBridge, type DownloadSong, type DownloadStatus } from '../lib/downloads'
import type { Playlist, Track } from '../types'

/** Tells the Android app which songs to keep, and hears back how far it got. Does nothing in a browser. */
export function useDownloads(userId: number | undefined, downloads: Playlist | undefined, tracks: Track[]) {
  const [status, setStatus] = useState<DownloadStatus | null>(null)
  useEffect(() => downloadsBridge?.listen(setStatus), [])
  const songs = useMemo(() => {
    const byId = new Map(tracks.map(track => [track.id, track]))
    return (downloads?.trackIds ?? []).flatMap(id => { const track = byId.get(id); return track?.audioUrl ? [{ id, stream: track.audioUrl, cover: track.cover } satisfies DownloadSong] : [] })
  }, [downloads, tracks])
  const list = JSON.stringify(songs)
  useEffect(() => {
    if (downloadsBridge && userId !== undefined && downloads) downloadsBridge.send({ type: 'downloads-list', userId, songs: JSON.parse(list) })
  }, [userId, downloads, list])
  return {
    status,
    isAvailable: Boolean(downloadsBridge),
    ids: songs.map(song => song.id),
    setOn: (on: boolean) => downloadsBridge?.send({ type: 'downloads-switch', on }),
    setMobileData: (on: boolean) => downloadsBridge?.send({ type: 'downloads-mobile', on }),
  }
}
