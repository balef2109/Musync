import { activeFilters, addedOptions, filterTracks, noFilters, speedOptions, type SongFilters } from './filters'
import { ratingOf } from './library'
import { moodOptions } from './moods'
import type { PlayHistoryEvent, Playlist, Track } from '../types'

const DAY = 24 * 60 * 60 * 1000

export type SmartOrder = 'added' | 'rating' | 'mostPlayed' | 'longestAgo' | 'title'
export type SmartRules = {
  filters: SongFilters
  /** Leave out songs played within this many days; 0 means any. */
  notPlayedDays: number
  /** Played at least this often; 0 means any. */
  minPlays: number
  neverPlayed: boolean
  order: SmartOrder
  /** The most songs to include; 0 means all. */
  limit: number
}
export type Listening = { favorites: string[]; playCounts: Record<string, number>; playHistory: PlayHistoryEvent[] }

export const orderOptions: { id: SmartOrder; name: string }[] = [
  { id: 'added', name: 'Newest first' },
  { id: 'rating', name: 'Highest rated' },
  { id: 'mostPlayed', name: 'Most played' },
  { id: 'longestAgo', name: 'Longest since played' },
  { id: 'title', name: 'Title' },
]
export const notPlayedOptions = [{ days: 30, name: 'A month' }, { days: 90, name: '3 months' }, { days: 365, name: 'A year' }]
export const minPlaysOptions = [3, 10, 25]
export const limitOptions = [25, 50, 100]
export const noRules: SmartRules = { filters: noFilters, notPlayedDays: 0, minPlays: 0, neverPlayed: false, order: 'added', limit: 0 }

/** Saved rules may come from another version of Musync, so anything not understood falls back to "any". */
export function readRules(saved: unknown): SmartRules {
  const rules = (saved && typeof saved === 'object' ? saved : {}) as Partial<SmartRules>
  const given = (rules.filters && typeof rules.filters === 'object' ? rules.filters : {}) as Partial<SongFilters>
  const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
  const list = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  const year = (value: unknown) => typeof value === 'string' ? value : ''
  return {
    filters: {
      genres: list(given.genres),
      stars: Math.min(5, number(given.stars)),
      unrated: given.unrated === true,
      yearFrom: year(given.yearFrom),
      yearTo: year(given.yearTo),
      moods: moodOptions.map(mood => mood.id).filter(mood => list(given.moods).includes(mood)),
      speeds: speedOptions.map(speed => speed.id).filter(speed => list(given.speeds).includes(speed)),
      addedDays: addedOptions.some(option => option.days === given.addedDays) ? given.addedDays! : 0,
      favorites: given.favorites === true,
    },
    notPlayedDays: number(rules.notPlayedDays),
    minPlays: number(rules.minPlays),
    neverPlayed: rules.neverPlayed === true,
    order: orderOptions.some(option => option.id === rules.order) ? rules.order! : 'added',
    limit: Math.floor(number(rules.limit)),
  }
}

/** The songs that fit the rules right now, in order. */
export function smartTracks(tracks: Track[], { filters, notPlayedDays, minPlays, neverPlayed, order, limit }: SmartRules, { favorites, playCounts, playHistory }: Listening, now = Date.now()) {
  const lastPlayed = new Map<string, number>()
  for (const { trackId, playedAt } of playHistory) lastPlayed.set(trackId, Math.max(playedAt, lastPlayed.get(trackId) ?? 0))
  const plays = (track: Track) => playCounts[track.id] ?? 0
  const last = (track: Track) => lastPlayed.get(track.id) ?? 0
  const found = filterTracks(tracks, filters, favorites, now).filter(track =>
    (!neverPlayed || (!plays(track) && !last(track))) && (neverPlayed || plays(track) >= minPlays) && (!notPlayedDays || last(track) < now - notPlayedDays * DAY))
  const byTitle = (a: Track, b: Track) => a.title.localeCompare(b.title)
  const compare: Record<SmartOrder, (a: Track, b: Track) => number> = {
    added: (a, b) => (b.addedAt ?? 0) - (a.addedAt ?? 0),
    rating: (a, b) => ratingOf(b) - ratingOf(a),
    mostPlayed: (a, b) => plays(b) - plays(a),
    longestAgo: (a, b) => last(a) - last(b),
    title: byTitle,
  }
  const sorted = found.sort((a, b) => compare[order](a, b) || byTitle(a, b))
  return limit ? sorted.slice(0, limit) : sorted
}

/** Playlists with the songs of smart ones filled in. */
export function fillPlaylists(playlists: Playlist[], tracks: Track[], listening: Listening) {
  return playlists.map(playlist => playlist.rules ? { ...playlist, trackIds: smartTracks(tracks, readRules(playlist.rules), listening).map(track => track.id) } : playlist)
}

/** The rules in words, such as "4+ stars · Not played in a month". */
export function describeRules(rules: SmartRules) {
  return [
    ...activeFilters(rules.filters).map(filter => filter.label),
    ...(rules.neverPlayed ? ['Never played'] : rules.minPlays ? [`Played ${rules.minPlays}+ times`] : []),
    ...(rules.notPlayedDays ? [`Not played in ${notPlayedOptions.find(option => option.days === rules.notPlayedDays)?.name.toLowerCase() ?? `${rules.notPlayedDays} days`}`] : []),
    ...(rules.limit ? [`First ${rules.limit}`] : []),
  ].join(' · ') || 'Every song'
}
