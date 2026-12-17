import { describe, expect, it } from 'vitest'
import { noFilters } from './filters'
import { describeRules, fillPlaylists, noRules, readRules, smartTracks } from './smart'
import type { Track } from '../types'

const DAY = 24 * 60 * 60 * 1000
const now = Date.UTC(2026, 11, 16)
const song = (id: string, values: Partial<Track> = {}): Track => ({ id, title: id, artist: 'Band', album: 'Album', duration: 200, cover: '', ...values })
const tracks = [song('a', { rating: '5', addedAt: 1 }), song('b', { rating: '4', addedAt: 3 }), song('c', { rating: '2', addedAt: 2 }), song('d', { addedAt: 4 })]
const listening = { favorites: [], playCounts: { a: 12, b: 4, c: 1 }, playHistory: [{ trackId: 'a', playedAt: now - 2 * DAY }, { trackId: 'b', playedAt: now - 60 * DAY }, { trackId: 'c', playedAt: now - 400 * DAY }] }
const ids = (rules: Partial<typeof noRules>) => smartTracks(tracks, { ...noRules, ...rules }, listening, now).map(track => track.id)

describe('smart playlists', () => {
  it('combines filters with listening history', () => {
    expect(ids({})).toEqual(['d', 'b', 'c', 'a'])
    expect(ids({ filters: { ...noFilters, stars: 4 }, notPlayedDays: 30 })).toEqual(['b'])
    expect(ids({ minPlays: 3 })).toEqual(['b', 'a'])
    expect(ids({ neverPlayed: true, minPlays: 3 })).toEqual(['d'])
  })
  it('puts songs in order before taking the first few', () => {
    expect(ids({ order: 'mostPlayed', limit: 2 })).toEqual(['a', 'b'])
    expect(ids({ order: 'longestAgo' })).toEqual(['d', 'c', 'b', 'a'])
    expect(ids({ order: 'rating', limit: 1 })).toEqual(['a'])
  })
  it('fills in smart playlists and leaves others alone', () => {
    const manual = { id: 'p', name: 'Mine', trackIds: ['a'] }
    const filled = fillPlaylists([manual, { id: 's', name: 'New', trackIds: [], rules: { order: 'title', limit: 2 } }], tracks, listening)
    expect(filled[0]).toBe(manual)
    expect(filled[1].trackIds).toEqual(['a', 'b'])
  })
  it('reads damaged or unknown rules safely', () => {
    expect(readRules(null)).toEqual(noRules)
    expect(readRules({ filters: { stars: 'x', genres: [1, 'Rock'], moods: ['gone'], addedDays: 5 }, order: 'gone', limit: -3 })).toEqual({ ...noRules, filters: { ...noFilters, genres: ['Rock'] } })
    const rules = { ...noRules, filters: { ...noFilters, stars: 4 }, notPlayedDays: 30, limit: 25 }
    expect(readRules(JSON.parse(JSON.stringify(rules)))).toEqual(rules)
    expect(describeRules(rules)).toBe('4+ stars · Not played in a month · First 25')
  })
})
