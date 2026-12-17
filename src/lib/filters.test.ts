import { describe, expect, it } from 'vitest'
import type { Track } from '../types'
import { activeFilters, filterOptions, filterTracks, noFilters, type SongFilters } from './filters'

const song = (id: string, extra: Partial<Track> = {}): Track => ({ id, title: id, artist: 'A', album: 'B', duration: 1, cover: '', ...extra })
const tracks = [
  song('a', { genre: 'Pop, Rock', year: '2008-10-24', rating: '5', bpm: '80', addedAt: 1000 }),
  song('b', { genre: 'rock', year: '1999', rating: '3', bpm: '130', addedAt: 100 * 86_400_000 }),
  song('c', { genre: 'Music', bpm: '110' }),
]
const find = (filters: Partial<SongFilters>, favorites: string[] = []) => filterTracks(tracks, { ...noFilters, ...filters }, favorites, 101 * 86_400_000).map(track => track.id)

describe('song filters', () => {
  it('shows everything when nothing is chosen', () => {
    expect(find({})).toEqual(['a', 'b', 'c'])
    expect(activeFilters(noFilters)).toEqual([])
  })
  it('lists each genre once, splits combined ones, and treats placeholders as no genre', () => {
    expect(filterOptions(tracks)).toEqual({ genres: [{ name: 'Rock', count: 2 }, { name: 'Pop', count: 1 }, { name: 'No genre', count: 1 }], decades: [2000, 1990] })
    expect(find({ genres: ['Rock'] })).toEqual(['a', 'b'])
    expect(find({ genres: ['Pop', 'No genre'] })).toEqual(['a', 'c'])
  })
  it('filters by stars or by songs without any', () => {
    expect(find({ stars: 3 })).toEqual(['a', 'b'])
    expect(find({ stars: 4 })).toEqual(['a'])
    expect(find({ unrated: true })).toEqual(['c'])
  })
  it('reads years from full dates and ignores a half-typed year', () => {
    expect(find({ yearFrom: '2000' })).toEqual(['a'])
    expect(find({ yearFrom: '2010', yearTo: '1990' })).toEqual(['a', 'b'])
    expect(find({ yearFrom: '19' })).toEqual(['a', 'b', 'c'])
  })
  it('combines different filters', () => {
    expect(find({ genres: ['Rock'], speeds: ['fast'] })).toEqual(['b'])
    expect(find({ addedDays: 7 })).toEqual(['b'])
    expect(find({ favorites: true, stars: 4 }, ['a', 'b'])).toEqual(['a'])
  })
  it('names each filter and can remove it', () => {
    const active = activeFilters({ ...noFilters, genres: ['Rock'], stars: 4, yearFrom: '1990', yearTo: '1999' })
    expect(active.map(item => item.label)).toEqual(['Rock', '4+ stars', '1990s'])
    expect(active[1].without).toMatchObject({ genres: ['Rock'], stars: 0, yearFrom: '1990' })
  })
})
