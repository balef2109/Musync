import type { Track } from '../types'
import { splitTagPosition } from './metadata'
import type { AudioTags } from './tags'

/** The editable details of a song, with blanks instead of missing values. */
export function createDraft(track: Track) {
  const trackPosition = splitTagPosition(track.trackNumber)
  const discPosition = splitTagPosition(track.discNumber)
  return { title: track.title, artist: track.artist, albumArtist: track.albumArtist || '', album: track.album, year: track.year || '', genre: track.genre || '', trackNumber: trackPosition.position, trackCount: track.trackCount || trackPosition.total, discNumber: discPosition.position, discCount: track.discCount || discPosition.total, composer: track.composer || '', notes: track.notes || '', publisher: track.publisher || '', copyright: track.copyright || '', language: track.language || '', isrc: track.isrc || '', mood: track.mood || '', bpm: track.bpm || '', musicalKey: track.musicalKey || '', rating: track.rating || '', lyrics: track.lyrics || '', cover: track.cover }
}

export type SongDraft = ReturnType<typeof createDraft>

/** Only the fields that were edited, so saving leaves the file's other tags alone. */
export function changedTags(track: Track, draft: SongDraft): AudioTags {
  const original = createDraft(track)
  const keys = Object.keys(draft) as (keyof SongDraft)[]
  return Object.fromEntries(keys.filter(key => draft[key] !== original[key]).map(key => [key, draft[key]]))
}
