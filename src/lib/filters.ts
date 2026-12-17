import type { Track } from '../types'
import { ratingOf } from './library'
import { feltTempo, moodOptions, moodScore, type MoodKey } from './moods'

export const NO_GENRE = 'No genre'
export type Speed = 'slow' | 'medium' | 'fast'
export type SongFilters = {
  /** Any of these genres. */
  genres: string[]
  /** This many stars or more; 0 means any. */
  stars: number
  unrated: boolean
  yearFrom: string
  yearTo: string
  /** Any of these moods. */
  moods: MoodKey[]
  speeds: Speed[]
  /** Added within this many days; 0 means any time. */
  addedDays: number
  favorites: boolean
}

export const noFilters: SongFilters = { genres: [], stars: 0, unrated: false, yearFrom: '', yearTo: '', moods: [], speeds: [], addedDays: 0, favorites: false }
export const speedOptions: { id: Speed; name: string; hint: string }[] = [
  { id: 'slow', name: 'Slow', hint: 'Under 90 BPM' },
  { id: 'medium', name: 'Medium', hint: '90 to 124 BPM' },
  { id: 'fast', name: 'Fast', hint: '125 BPM and up' },
]
export const addedOptions = [{ days: 7, name: 'Past week' }, { days: 30, name: 'Past month' }, { days: 365, name: 'Past year' }]

const sameText = (value: string) => value.toLocaleLowerCase()
/** "Pop, Rock" is two genres. Placeholders such as "Music" count as none. */
export const genresOf = (track: Track) => (track.genre ?? '').split(/[,;/|]/).map(genre => genre.trim()).filter(genre => genre && !/^(music|other|unknown( genre)?|undefined|misc(ellaneous)?|none|genre|default|general)$/i.test(genre))
export const yearOf = (track: Track) => Number(track.year?.match(/\d{4}/)?.[0]) || null
const speedOf = (track: Track): Speed | null => {
  const tempo = feltTempo(track)
  return tempo === null ? null : tempo < 90 ? 'slow' : tempo < 125 ? 'medium' : 'fast'
}

/** Only whole years count, so a half-typed one does not empty the list. Either order works. */
function yearRange({ yearFrom, yearTo }: SongFilters) {
  const read = (value: string) => /^\d{4}$/.test(value) ? Number(value) : null
  const from = read(yearFrom)
  const to = read(yearTo)
  return from !== null && to !== null && from > to ? { from: to, to: from } : { from, to }
}

/** What the library offers to filter by, with the most common genres first. */
export function filterOptions(tracks: Track[]) {
  const genres = new Map<string, { name: string; count: number }>()
  const decades = new Set<number>()
  let withoutGenre = 0
  for (const track of tracks) {
    const names = new Map(genresOf(track).map(name => [sameText(name), name]))
    if (!names.size) withoutGenre += 1
    for (const [key, name] of names) genres.set(key, { name: genres.get(key)?.name ?? name, count: (genres.get(key)?.count ?? 0) + 1 })
    const year = yearOf(track)
    if (year) decades.add(Math.floor(year / 10) * 10)
  }
  const sorted = [...genres.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  return { genres: withoutGenre ? [...sorted, { name: NO_GENRE, count: withoutGenre }] : sorted, decades: [...decades].sort((a, b) => b - a) }
}

/** Songs that fit every kind of filter in use. */
export function filterTracks(tracks: Track[], filters: SongFilters, favorites: string[], now = Date.now()) {
  const favoriteIds = new Set(favorites)
  const genres = new Set(filters.genres.map(sameText))
  const { from, to } = yearRange(filters)
  return tracks.filter(track => {
    if (filters.favorites && !favoriteIds.has(track.id)) return false
    if (filters.unrated ? ratingOf(track) > 0 : ratingOf(track) < filters.stars) return false
    if (genres.size) {
      const own = genresOf(track)
      if (!(own.length ? own.some(genre => genres.has(sameText(genre))) : genres.has(sameText(NO_GENRE)))) return false
    }
    if (from !== null || to !== null) {
      const year = yearOf(track)
      if (!year || (from !== null && year < from) || (to !== null && year > to)) return false
    }
    if (filters.moods.length && !filters.moods.some(mood => moodScore(track, mood, favoriteIds).matched)) return false
    if (filters.speeds.length) {
      const speed = speedOf(track)
      if (!speed || !filters.speeds.includes(speed)) return false
    }
    return !filters.addedDays || (track.addedAt ?? 0) >= now - filters.addedDays * 24 * 60 * 60 * 1000
  })
}

/** Each filter in use, in words, with the filters that remain once it is removed. */
export function activeFilters(filters: SongFilters): { label: string; without: SongFilters }[] {
  const { from, to } = yearRange(filters)
  return [
    ...(filters.favorites ? [{ label: 'Favorites', without: { ...filters, favorites: false } }] : []),
    ...filters.genres.map(genre => ({ label: genre, without: { ...filters, genres: filters.genres.filter(item => item !== genre) } })),
    ...(filters.unrated ? [{ label: 'Not rated', without: { ...filters, unrated: false } }] : filters.stars ? [{ label: filters.stars === 5 ? '5 stars' : `${filters.stars}+ ${filters.stars === 1 ? 'star' : 'stars'}`, without: { ...filters, stars: 0 } }] : []),
    ...(from !== null || to !== null ? [{ label: from === null ? `Up to ${to}` : to === null ? `${from} and later` : from === to ? String(from) : from % 10 === 0 && to === from + 9 ? `${from}s` : `${from}–${to}`, without: { ...filters, yearFrom: '', yearTo: '' } }] : []),
    ...filters.moods.map(mood => ({ label: moodOptions.find(option => option.id === mood)!.name, without: { ...filters, moods: filters.moods.filter(item => item !== mood) } })),
    ...filters.speeds.map(speed => ({ label: speedOptions.find(option => option.id === speed)!.name, without: { ...filters, speeds: filters.speeds.filter(item => item !== speed) } })),
    ...(filters.addedDays ? [{ label: `Added: ${addedOptions.find(option => option.days === filters.addedDays)!.name.toLowerCase()}`, without: { ...filters, addedDays: 0 } }] : []),
  ]
}
