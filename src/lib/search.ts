import type { Track } from '../types'

export type SearchResults = {
  songs: Track[]
  /** One song from each matching album. */
  albums: Track[]
  artists: string[]
}

/** A row in the search box's drop-down. `all` opens the results page. */
export type Suggestion = { kind: 'artist'; artist: string } | { kind: 'album'; track: Track } | { kind: 'song'; track: Track } | { kind: 'all' }
export const suggestionId = (index: number) => `search-suggestion-${index}`

/** Ignores capitals, accents, apostrophes and dots, so "beyonce" finds "Beyoncé" and "dc" finds "D.C." */
export function simplify(text: string) {
  const plain = text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
  return plain.replace(/['’‘`.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || plain.trim()
}

type Simple = { title: string; artist: string; album: string; all: string }
const simplified = new WeakMap<Track, Simple>()
function simple(track: Track): Simple {
  const known = simplified.get(track)
  if (known) return known
  const [title, artist, album] = [track.title, track.artist, track.album].map(text => simplify(text ?? ''))
  const made = { title, artist, album, all: `${title} ${artist} ${album}` }
  simplified.set(track, made)
  return made
}

/** Lower is closer: the whole name, its start, the start of a word in it, anywhere in it, or only in other details. */
const closeness = (name: string, query: string) => name === query ? 0 : name.startsWith(query) ? 1 : ` ${name}`.includes(` ${query}`) ? 2 : name.includes(query) ? 3 : 4

/** Every word has to match, in any order, so "numb linkin" finds Numb by Linkin Park. The closest names come first. */
export function searchLibrary(tracks: Track[], search: string): SearchResults {
  const query = simplify(search)
  const words = query.split(' ').filter(Boolean)
  if (!words.length) return { songs: [], albums: [], artists: [] }
  const fits = (text: string) => words.every(word => text.includes(word))
  const songs: Track[] = []
  const albums = new Map<string, Track>()
  const artists = new Map<string, string>()
  for (const track of tracks) {
    const { artist, album, all } = simple(track)
    if (!fits(all)) continue
    songs.push(track)
    if (fits(artist)) artists.set(track.artist, artist)
    // Songs without an album share a placeholder name, so an artist's name does not lead to it.
    if (!albums.has(track.album) && (fits(album) || (album !== 'unknown album' && fits(`${album} ${artist}`)))) albums.set(track.album, track)
  }
  const byCloseness = <Item,>(items: Item[], name: (item: Item) => string) => items
    .map(item => ({ item, name: name(item), rank: closeness(name(item), query) }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .map(({ item }) => item)
  return {
    songs: byCloseness(songs, track => simple(track).title),
    albums: byCloseness([...albums.values()], track => simple(track).album),
    artists: byCloseness([...artists.keys()], artist => artists.get(artist)!),
  }
}
