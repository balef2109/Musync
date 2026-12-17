import type { Playlist } from '../types'

export type Synced = { favorites: string[]; playlists: Playlist[] }
export type SyncChange =
  | { type: 'favorite'; id: string; favorite: boolean }
  | { type: 'savePlaylist'; playlist: Playlist }
  | { type: 'deletePlaylist'; id: string }

const samePlaylist = (a: Playlist, b: Playlist) => a === b || (a.name === b.name && JSON.stringify(a.rules) === JSON.stringify(b.rules) && a.trackIds.length === b.trackIds.length && a.trackIds.every((id, index) => id === b.trackIds[index]))

/** The smallest set of changes that brings the server up to date, so other devices' changes are left alone. */
export function findChanges(before: Synced, after: Synced): SyncChange[] {
  const oldFavorites = new Set(before.favorites)
  const newFavorites = new Set(after.favorites)
  const oldPlaylists = new Map(before.playlists.map(playlist => [playlist.id, playlist]))
  const newPlaylistIds = new Set(after.playlists.map(playlist => playlist.id))
  return [
    ...after.favorites.filter(id => !oldFavorites.has(id)).map(id => ({ type: 'favorite' as const, id, favorite: true })),
    ...before.favorites.filter(id => !newFavorites.has(id)).map(id => ({ type: 'favorite' as const, id, favorite: false })),
    ...after.playlists.filter(playlist => { const old = oldPlaylists.get(playlist.id); return !old || !samePlaylist(old, playlist) }).map(playlist => ({ type: 'savePlaylist' as const, playlist })),
    ...before.playlists.filter(playlist => !newPlaylistIds.has(playlist.id)).map(playlist => ({ type: 'deletePlaylist' as const, id: playlist.id })),
  ]
}
