import type { Playlist, SortDirection, SortField, Track } from '../types'

export const covers = [
  'https://images.unsplash.com/photo-1519608487953-e999c86e7455?w=640&auto=format&fit=crop&q=85',
  'https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=640&auto=format&fit=crop&q=85',
  'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=640&auto=format&fit=crop&q=85',
  'https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=640&auto=format&fit=crop&q=85',
  'https://images.unsplash.com/photo-1511379938547-c1f69419868d?w=640&auto=format&fit=crop&q=85',
  'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?w=640&auto=format&fit=crop&q=85',
]

/** Optional sample music, added only when someone asks for it. */
export const createSampleTracks = (): Track[] => Array.from({ length: 6 }, (_, index) => ({
  id: `sample-${index + 1}`,
  title: `SoundHelix Song ${index + 1}`,
  artist: 'SoundHelix',
  album: 'SoundHelix Samples',
  genre: 'Electronic',
  trackNumber: String(index + 1),
  duration: 0,
  cover: covers[index],
  audioUrl: `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${index + 1}.mp3`,
  source: 'demo',
  addedAt: Date.now() - index,
}))

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const position = (value?: string) => Number.parseInt(value || '', 10) || Number.MAX_SAFE_INTEGER

/** A song's rating in whole stars, or 0 when it has none. */
export const ratingOf = (track: Track) => Math.min(5, Math.max(0, Math.round(Number(track.rating) || 0)))

/** Move one ID next to another in a list. */
export function moveId(ids: string[], sourceId: string, targetId: string, placeAfter: boolean) {
  if (sourceId === targetId || !ids.includes(sourceId) || !ids.includes(targetId)) return ids
  const moved = ids.filter(id => id !== sourceId)
  moved.splice(moved.indexOf(targetId) + (placeAfter ? 1 : 0), 0, sourceId)
  return moved
}

/** Undo a removal: put songs back where they were, and keep every change made since. */
export function restoreIds(current: string[], before: string[], removed: string[]) {
  const returning = new Set(removed)
  const restored = [...current]
  before.forEach((id, index) => {
    if (!returning.has(id) || restored.includes(id)) return
    const previous = before.slice(0, index).findLast(other => restored.includes(other))
    restored.splice(previous === undefined ? 0 : restored.indexOf(previous) + 1, 0, id)
  })
  return restored
}

export type TrackOrder = { by: 'asGiven' } | { by: 'added' } | { by: 'album' } | { by: SortField; direction: SortDirection }

export function orderTracks(tracks: Track[], order: TrackOrder): Track[] {
  if (order.by === 'asGiven') return tracks
  if (order.by === 'added') return [...tracks].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
  if (order.by === 'album') {
    const disc = (track: Track) => Number.parseInt(track.discNumber || '', 10) || 1
    return [...tracks].sort((a, b) => disc(a) - disc(b) || position(a.trackNumber) - position(b.trackNumber) || collator.compare(a.title, b.title))
  }
  const { by, direction } = order
  if (by === 'rating') {
    // Songs without a rating stay last either way.
    const rank = (track: Track) => { const rating = ratingOf(track); return rating ? (direction === 'asc' ? rating : -rating) : 9 }
    return [...tracks].sort((a, b) => rank(a) - rank(b) || collator.compare(a.title, b.title))
  }
  return [...tracks].sort((a, b) => collator.compare(a[by], b[by]) * (direction === 'asc' ? 1 : -1))
}

/**
 * Match freshly synced NAS songs to ones already in the library so they keep their IDs,
 * and with them their playlists, favorites and play counts.
 */
export function reconcileNasTracks(synced: Track[], existing: Track[]) {
  const known = new Map<string, Track[]>()
  for (const track of existing) {
    if (track.source !== 'nas' || !track.remoteId) continue
    const key = String(track.remoteId)
    known.set(key, [...(known.get(key) || []), track])
  }
  const replacedIds = new Map<string, string>()
  const tracks = synced.map(track => {
    const matches = known.get(String(track.remoteId))
    if (!matches) return track
    known.delete(String(track.remoteId))
    const kept = matches.find(item => item.file) ?? matches[0]
    for (const match of matches) if (match.id !== kept.id) replacedIds.set(match.id, kept.id)
    return { ...track, id: kept.id, file: kept.file, fileName: kept.fileName, addedAt: kept.addedAt ?? track.addedAt }
  })
  return { tracks, replacedIds }
}

export const replaceIds = (ids: string[], replacedIds: ReadonlyMap<string, string>) =>
  [...new Set(ids.map(id => replacedIds.get(id) ?? id))]

const legacyDemoIds = ['1', '2', '3', '4', '5', '6', '7', '8']
const legacyDemoPlaylists = new Map([['p1', 'Late night drive'], ['p2', 'Focus mode']])

/** Clear references to the demo songs that earlier versions always added. */
export function removeLegacyDemo(favorites: string[], playlists: Playlist[], libraryIds: ReadonlySet<string>) {
  const gone = new Set(legacyDemoIds.filter(id => !libraryIds.has(id)))
  return {
    favorites: favorites.filter(id => !gone.has(id)),
    playlists: playlists
      .map(playlist => ({ ...playlist, trackIds: playlist.trackIds.filter(id => !gone.has(id)) }))
      .filter(playlist => playlist.trackIds.length > 0 || legacyDemoPlaylists.get(playlist.id) !== playlist.name),
  }
}
