import { describe, expect, it } from 'vitest'
import type { Track } from '../types'
import { searchLibrary } from './search'

const song = (title: string, artist: string, album: string): Track => ({ id: title, title, artist, album, duration: 1, cover: '' })
const tracks = [
  song('In the End', 'Linkin Park', 'Hybrid Theory'),
  song('Numb', 'Linkin Park', 'Meteora'),
  song('Faint', 'Linkin Park', 'Meteora'),
  song('Halo', 'Beyoncé', 'I Am…'),
  song('Jackie', 'Fontaines D.C.', 'Skinty Fia'),
  song("Don't Stop", 'Nobody', 'Unknown album'),
  song('Comfortably Numb', 'Pink Floyd', 'The Wall'),
]
const find = (search: string) => {
  const { songs, albums, artists } = searchLibrary(tracks, search)
  return { songs: songs.map(track => track.title), albums: albums.map(track => track.album), artists }
}

describe('search', () => {
  it('finds an artist, their albums once each, and their songs', () => {
    expect(find('linkin')).toEqual({ songs: ['Faint', 'In the End', 'Numb'], albums: ['Hybrid Theory', 'Meteora'], artists: ['Linkin Park'] })
  })
  it('puts the closest names first', () => {
    expect(find('numb').songs).toEqual(['Numb', 'Comfortably Numb'])
    expect(find('p').artists).toEqual(['Pink Floyd', 'Linkin Park'])
  })
  it('matches words in any order across title, artist and album', () => {
    expect(find('numb linkin')).toEqual({ songs: ['Numb'], albums: [], artists: [] })
    expect(find('park meteora').albums).toEqual(['Meteora'])
  })
  it('ignores accents, apostrophes, dots and capitals', () => {
    expect(find('BEYONCE').artists).toEqual(['Beyoncé'])
    expect(find('dont stop').songs).toEqual(["Don't Stop"])
    expect(find('fontaines dc').artists).toEqual(['Fontaines D.C.'])
  })
  it('does not offer the placeholder album for an artist', () => {
    expect(find('nobody').albums).toEqual([])
    expect(find('unknown').albums).toEqual(['Unknown album'])
  })
  it('finds nothing for an empty search', () => {
    expect(find('  ')).toEqual({ songs: [], albums: [], artists: [] })
  })
})
