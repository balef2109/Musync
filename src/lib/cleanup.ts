import { genresOf } from './filters'
import type { Track } from '../types'
import type { AudioTags } from './tags'

const LENGTH_TOLERANCE = 3

/** Letters and digits only, in lower case, without accents, so "Beyoncé" and "BEYONCE" are the same. */
const plain = (text: string) => {
  const simple = text.normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLocaleLowerCase().replace(/&/g, ' and ')
  return simple.replace(/[^\p{L}\p{N}\p{M}]/gu, '') || simple.trim()
}

/** Words added to a title that do not make it another recording. "Remix" or "Live" would, so those stay. */
const NOISE = /[([]\s*(official\s*)?(music\s*|lyrics?\s*)?(video|audio|visuali[sz]er|lyrics?|hd|hq|4k)(\s*video)?\s*[)\]]/gi
const FEATURED = /\s*[([]?\s*\b(feat|ft|featuring)\b\.?\s[^)\]]*[)\]]?/gi
const titleKey = (track: Track) => plain(track.title.replace(NOISE, ' ').replace(FEATURED, ' ') || track.title)
const artistKey = (track: Track) => plain(track.artist.replace(FEATURED, '') || track.artist)

/** Which copy to suggest keeping: lossless first, then the highest quality, then the one with the most details. */
export const formatOf = (track: Track) => (track.fileName?.match(/\.([a-z0-9]{2,4})$/i)?.[1] ?? '').toUpperCase()
export const bitrateOf = (track: Track) => track.size && track.duration ? Math.round(track.size * 8 / track.duration / 1000) : null
const isLossless = (track: Track) => ['FLAC', 'WAV'].includes(formatOf(track))
const detailCount = (track: Track) => [track.year, track.genre, track.trackNumber, track.albumArtist, track.composer, hasCover(track) && 'cover', hasAlbum(track) && 'album'].filter(Boolean).length

/** A stable name for a set of songs, to remember that they are not duplicates. */
export const groupKey = (tracks: Track[]) => tracks.map(track => track.id).sort().join('+')

/** Songs with the same title and artist and about the same length, best copy first. */
export function findDuplicates(tracks: Track[]) {
  const byName = new Map<string, Track[]>()
  for (const track of tracks) {
    if (isUnknown(track.artist)) continue
    const key = `${artistKey(track)}\n${titleKey(track)}`
    byName.set(key, [...(byName.get(key) ?? []), track])
  }
  const groups: Track[][] = []
  for (const same of byName.values()) {
    if (same.length < 2) continue
    // Compared with the shortest of the group, so many small differences cannot add up.
    let group: Track[] = []
    for (const track of [...same].sort((a, b) => a.duration - b.duration)) {
      if (group.length && track.duration - group[0].duration <= LENGTH_TOLERANCE) group.push(track)
      else groups.push(group = [track])
    }
  }
  return groups.filter(group => group.length > 1).map(group => group.sort((a, b) => Number(isLossless(b)) - Number(isLossless(a)) || (bitrateOf(b) ?? 0) - (bitrateOf(a) ?? 0) || detailCount(b) - detailCount(a)))
    .sort((a, b) => a[0].artist.localeCompare(b[0].artist) || a[0].title.localeCompare(b[0].title))
}

const isUnknown = (value?: string) => !value?.trim() || /^unknown( (artist|album))?$/i.test(value.trim())
const hasCover = (track: Track) => Boolean(track.cover) && track.cover !== '/no-cover.svg'
const hasAlbum = (track: Track) => !isUnknown(track.album)

export type MissingKind = 'artwork' | 'artist' | 'album' | 'year' | 'genre'
export const missingOptions: { id: MissingKind; name: string }[] = [{ id: 'artwork', name: 'Artwork' }, { id: 'artist', name: 'Artist' }, { id: 'album', name: 'Album' }, { id: 'year', name: 'Year' }, { id: 'genre', name: 'Genre' }]

/** What a song lacks. A genre Musync worked out itself counts as having one. */
export const missingFrom = (track: Track): MissingKind[] => [
  ...(hasCover(track) ? [] : ['artwork' as const]),
  ...(isUnknown(track.artist) ? ['artist' as const] : []),
  ...(hasAlbum(track) ? [] : ['album' as const]),
  ...(track.year?.trim() ? [] : ['year' as const]),
  ...(genresOf(track).length ? [] : ['genre' as const]),
]

export type NameKind = 'artist' | 'album' | 'genre'
export type NameGroup = { kind: NameKind; /** For albums, whose they are. */ artist?: string; /** The spellings in use, most common first. */ names: { name: string; trackIds: string[] }[] }

/** Whether two keys differ by one added, missing or changed letter. Numbers never count: "Vol. 1" and "Vol. 2" are different. */
function isOneLetterApart(a: string, b: string) {
  if (a.length > b.length) [a, b] = [b, a]
  if (a.length < 8 || b.length - a.length > 1) return false
  let start = 0
  while (start < a.length && a[start] === b[start]) start += 1
  const sameRest = a.length === b.length ? a.slice(start + 1) === b.slice(start + 1) : a.slice(start) === b.slice(start + 1)
  return sameRest && !/\p{N}/u.test((a[start] ?? '') + b[start]) && a.replace(/\P{N}/gu, '') === b.replace(/\P{N}/gu, '')
}

function similarNames(kind: NameKind, entries: { name: string; trackId: string }[], artist?: string): NameGroup[] {
  const spellings = new Map<string, Set<string>>()
  for (const { name, trackId } of entries) {
    const clean = name.trim()
    if (clean && !isUnknown(clean)) spellings.set(clean, (spellings.get(clean) ?? new Set()).add(trackId))
  }
  const byKey = new Map<string, string[]>()
  for (const name of spellings.keys()) { const key = plain(name.replace(/^the\s+/i, '')); byKey.set(key, [...(byKey.get(key) ?? []), name]) }
  const keys = [...byKey.keys()].sort()
  const joined = new Set<string>()
  const groups: NameGroup[] = []
  for (const key of keys) {
    if (joined.has(key)) continue
    const alike = keys.filter(other => other === key || (!joined.has(other) && isOneLetterApart(key, other)))
    alike.forEach(other => joined.add(other))
    const names = alike.flatMap(other => byKey.get(other)!)
    if (names.length > 1) groups.push({ kind, artist, names: names.map(name => ({ name, trackIds: [...spellings.get(name)!] })).sort((a, b) => b.trackIds.length - a.trackIds.length || a.name.localeCompare(b.name)) })
  }
  return groups
}

/** The same artist, album or genre written in different ways. */
export function findNameGroups(tracks: Track[]): NameGroup[] {
  const artists = similarNames('artist', tracks.flatMap(track => [track.artist, ...(track.albumArtist ? [track.albumArtist] : [])].map(name => ({ name, trackId: track.id }))))
  const byArtist = new Map<string, Track[]>()
  for (const track of tracks) { const key = plain(track.albumArtist || track.artist); byArtist.set(key, [...(byArtist.get(key) ?? []), track]) }
  const albums = [...byArtist.values()].flatMap(own => similarNames('album', own.map(track => ({ name: track.album, trackId: track.id })), own[0].albumArtist || own[0].artist))
  const genres = similarNames('genre', tracks.filter(track => !track.automatic?.includes('genre')).flatMap(track => genresOf(track).map(name => ({ name, trackId: track.id }))))
  return [...artists, ...albums, ...genres]
}

/** The edits that give every song in a group the chosen name. Songs that already use it are left alone. */
export function renameChanges({ kind, names }: NameGroup, chosen: string, tracks: Track[]): { tracks: Track[]; changes: AudioTags }[] {
  const old = new Set(names.map(item => item.name))
  const ids = new Set(names.flatMap(item => item.trackIds))
  const grouped = new Map<string, { tracks: Track[]; changes: AudioTags }>()
  for (const track of tracks) {
    if (!ids.has(track.id)) continue
    const changes: AudioTags = {}
    if (kind === 'artist') {
      if (old.has(track.artist.trim()) && track.artist !== chosen) changes.artist = chosen
      if (track.albumArtist && old.has(track.albumArtist.trim()) && track.albumArtist !== chosen) changes.albumArtist = chosen
    } else if (kind === 'album') {
      if (track.album !== chosen) changes.album = chosen
    } else {
      const genre = [...new Set((track.genre ?? '').split(/[,;/|]/).map(name => name.trim()).filter(Boolean).map(name => old.has(name) ? chosen : name))].join(', ')
      if (genre !== track.genre) changes.genre = genre
    }
    if (!Object.keys(changes).length) continue
    const key = JSON.stringify(changes)
    grouped.set(key, { changes, tracks: [...(grouped.get(key)?.tracks ?? []), track] })
  }
  return [...grouped.values()]
}
