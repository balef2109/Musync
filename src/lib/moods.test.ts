import { describe, expect, it } from 'vitest'
import type { Track } from '../types'
import { buildMoodMix, type MoodKey } from './moods'

const song = (id: string, extra: Partial<Track> = {}): Track => ({ id, title: id, artist: 'A', album: 'B', duration: 1, cover: '', ...extra })
const mix = (mood: MoodKey, tracks: Track[]) => buildMoodMix(tracks, mood, []).tracks.map(track => track.id)

describe('mood mixes', () => {
  it('never pads a mix with songs that do not fit', () => {
    expect(buildMoodMix([song('unknown'), song('Rock ballad of calm')], 'calm', [])).toEqual({ tracks: [], matchCount: 0 })
  })
  it('matches whole words in genres and ignores titles', () => {
    const tracks = [song('sonata', { genre: 'Classical' }), song('oldie', { genre: 'Classic Rock' }), song('Full House')]
    expect(mix('nostalgic', tracks)).toEqual(['oldie'])
    expect(mix('energetic', tracks)).toEqual(['oldie'])
    expect(mix('calm', tracks)).toEqual(['sonata'])
    expect(mix('energetic', [song('a', { genre: 'Pop, Hip-Hop' }), song('b', { genre: 'Drum and Bass' })])).toEqual(['a', 'b'])
  })
  it('places songs without a genre by their sound', () => {
    const tracks = [song('quiet', { energy: 0.2, bpm: '72', musicalKey: 'C' }), song('loud', { energy: 0.8, bpm: '150', musicalKey: 'Em' }), song('bright', { energy: 0.55, bpm: '112', musicalKey: 'G' })]
    expect(mix('calm', tracks)).toEqual(['quiet'])
    expect(mix('energetic', tracks)).toEqual(['loud'])
    expect(mix('uplifting', tracks)).toEqual(['bright'])
  })
  it('lets the sound overrule a genre that does not suit the song', () => {
    expect(mix('energetic', [song('ballad', { genre: 'Rock', energy: 0.2, bpm: '70' })])).toEqual([])
    expect(mix('calm', [song('stomper', { genre: 'Folk', energy: 0.8, bpm: '140' })])).toEqual([])
  })
  it('trusts a mood tag over everything else', () => {
    const track = song('a', { mood: 'Relaxed', genre: 'Metal', energy: 0.75 })
    expect(mix('energetic', [track])).toEqual([])
    expect(mix('calm', [track])).toEqual(['a'])
  })
  it('reads the year from a full date', () => {
    expect(mix('nostalgic', [song('old', { year: '1998-05-12' }), song('new', { year: '2021' })])).toEqual(['old'])
  })
  it('varies a new mix but only among songs that fit', () => {
    const tracks = Array.from({ length: 30 }, (_, i) => song(`s${i}`, { genre: i < 20 ? 'Ambient' : 'Metal' }))
    const made = buildMoodMix(tracks, 'calm', [], 12, true)
    expect(made.tracks).toHaveLength(12)
    expect(made.matchCount).toBe(20)
    expect(made.tracks.every(track => track.genre === 'Ambient')).toBe(true)
  })
})
