import { describe, expect, it } from 'vitest'
import { findDuplicates, findNameGroups, missingFrom, renameChanges } from './cleanup'
import type { Track } from '../types'

let next = 0
const song = (values: Partial<Track>): Track => ({ id: `t${next += 1}`, title: 'Song', artist: 'Band', album: 'Album', duration: 200, cover: '/cover.jpg', ...values })

describe('duplicates', () => {
  it('finds the same song under slightly different names, best copy first', () => {
    const small = song({ title: 'Reignite', artist: 'Malukah', fileName: 'a.mp3', size: 3_200_000 })
    const large = song({ title: 'Reignite (Official Video)', artist: 'MALUKAH', fileName: 'b.mp3', size: 8_000_000, duration: 202 })
    const lossless = song({ title: 'Reignite', artist: 'Malukah', fileName: 'c.flac', size: 6_000_000, duration: 201 })
    expect(findDuplicates([small, large, lossless])).toEqual([[lossless, large, small]])
    expect(findDuplicates([song({ title: 'God Is A Weapon (feat. Marilyn Manson)' }), song({ title: 'God is a weapon' })])).toHaveLength(1)
  })
  it('keeps other versions, other lengths and unknown artists apart', () => {
    expect(findDuplicates([song({ title: 'Reignite' }), song({ title: 'Reignite (Remix)' }), song({ title: 'Reignite (Live)' })])).toEqual([])
    expect(findDuplicates([song({ duration: 200 }), song({ duration: 204 })])).toEqual([])
    expect(findDuplicates([song({ artist: 'Unknown artist' }), song({ artist: 'Unknown artist' })])).toEqual([])
  })
})

it('lists what a song is missing', () => {
  expect(missingFrom(song({ year: '2020', genre: 'Rock' }))).toEqual([])
  expect(missingFrom(song({ cover: '/no-cover.svg', artist: 'Unknown artist', album: 'Unknown album', genre: 'Other' }))).toEqual(['artwork', 'artist', 'album', 'year', 'genre'])
})

describe('names', () => {
  it('groups spellings of one name, most used first', () => {
    const groups = findNameGroups([song({ artist: 'Bad Omens' }), song({ artist: 'Bad Omens' }), song({ artist: 'BAD OMENS' }), song({ artist: 'Beyoncé' }), song({ artist: 'Beyonce' })])
    expect(groups.map(group => [group.kind, ...group.names.map(item => item.name)])).toEqual([['artist', 'Bad Omens', 'BAD OMENS'], ['artist', 'Beyonce', 'Beyoncé']])
  })
  it('spots one wrong letter in longer names, but not different numbers or short names', () => {
    expect(findNameGroups([song({ artist: 'Marilyn Manson' }), song({ artist: 'Marylin Manson' }), song({ artist: 'Marilyn Mansonn' })])).toHaveLength(1)
    expect(findNameGroups([song({ album: 'Greatest Hits 1' }), song({ album: 'Greatest Hits 2' }), song({ artist: 'Muse' }), song({ artist: 'Mute' })])).toEqual([])
  })
  it('does not join albums of different artists, or scripts whose marks matter', () => {
    expect(findNameGroups([song({ artist: 'One', album: 'Debut' }), song({ artist: 'Two', album: 'DEBUT' }), song({ artist: 'が' }), song({ artist: 'か' })])).toEqual([])
  })
  it('changes only the songs and the part of the genre that need it', () => {
    const tracks = [song({ genre: 'Hip-Hop' }), song({ genre: 'Hip-Hop' }), song({ genre: 'Rock, Hip Hop' })]
    const [group] = findNameGroups(tracks)
    expect(renameChanges(group, 'Hip-Hop', tracks)).toEqual([{ changes: { genre: 'Rock, Hip-Hop' }, tracks: [tracks[2]] }])
  })
  it('renames the album artist together with the artist', () => {
    const tracks = [song({ artist: 'BAD OMENS', albumArtist: 'BAD OMENS' }), song({ artist: 'Bad Omens' })]
    expect(renameChanges(findNameGroups(tracks)[0], 'Bad Omens', tracks)).toEqual([{ changes: { artist: 'Bad Omens', albumArtist: 'Bad Omens' }, tracks: [tracks[0]] }])
  })
})
