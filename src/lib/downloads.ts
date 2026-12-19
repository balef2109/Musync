import type { Playlist } from '../types'

/** One playlist per person whose songs the Android app can keep on the phone. */
export const DOWNLOADS_ID = 'downloads'
export const isDownloads = (playlist?: Pick<Playlist, 'id'> | null) => playlist?.id === DOWNLOADS_ID
export const downloadsFirst = <T extends Pick<Playlist, 'id'>>(playlists: T[]) => [...playlists.filter(isDownloads), ...playlists.filter(playlist => !isDownloads(playlist))]

/** What the app says about this phone's copy. */
export type DownloadStatus = {
  on: boolean
  mobileData: boolean
  /** The app opened its saved copy because Musync could not be reached. */
  offline: boolean
  saved: string[]
  failed: string[]
  current: string | null
  bytes: number
  waitingForWifi: boolean
}
export type DownloadMark = 'saved' | 'saving' | 'waiting' | 'failed'
export type DownloadSong = { id: string; stream: string; cover: string }

type Bridge = { send: (message: object) => void; listen: (listener: (status: DownloadStatus) => void) => () => void }
/** Only the Android app has this, from its bridge.js. */
export const downloadsBridge = (globalThis as { musyncDownloads?: Bridge }).musyncDownloads ?? null

export function markFor(status: DownloadStatus | null, id: string): DownloadMark | null {
  if (!status?.on) return null
  if (status.saved.includes(id)) return 'saved'
  if (status.failed.includes(id)) return 'failed'
  return status.current === id ? 'saving' : 'waiting'
}

const songs = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'song' : 'songs'}`
export const formatSize = (bytes: number) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`

/** The line under the switch. */
export function downloadSummary(status: DownloadStatus | null, ids: string[]) {
  if (!status) return 'Checking this phone…'
  if (!status.on) return 'Off. Turn on to listen to these songs without a connection.'
  if (!ids.length) return 'On. Songs you add here are saved on this phone.'
  const saved = new Set(status.saved)
  const done = ids.filter(id => saved.has(id)).length
  const failed = ids.filter(id => status.failed.includes(id)).length
  const size = status.bytes ? ` · ${formatSize(status.bytes)}` : ''
  if (done === ids.length) return `${songs(done)} saved on this phone${size}`
  if (status.waitingForWifi) return `${done} of ${songs(ids.length)} saved${size}. Waiting for Wi-Fi`
  if (failed && done + failed === ids.length) return `${done} of ${songs(ids.length)} saved${size}. ${failed} could not be saved`
  return `Saving ${done + 1} of ${ids.length}${size}`
}
