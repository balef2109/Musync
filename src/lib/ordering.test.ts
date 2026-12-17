import { expect, it } from 'vitest'
import type { Track } from '../types'
import { moveId, orderTracks, ratingOf } from './library'

const song = (title: string, rating?: string): Track => ({ id: title, title, artist: '', album: '', duration: 1, cover: '', rating })

it('moves songs up and down a list', () => {
  expect(moveId(['a', 'b', 'c', 'd'], 'a', 'c', true)).toEqual(['b', 'c', 'a', 'd'])
  expect(moveId(['a', 'b', 'c', 'd'], 'd', 'b', false)).toEqual(['a', 'd', 'b', 'c'])
  expect(moveId(['a', 'b'], 'a', 'missing', true)).toEqual(['a', 'b'])
})
it('sorts by rating with unrated songs last both ways', () => {
  const songs = [song('none'), song('two', '2'), song('five', '5'), song('odd', '9 stars')]
  expect(orderTracks(songs, { by: 'rating', direction: 'desc' }).map(track => track.id)).toEqual(['five', 'two', 'none', 'odd'])
  expect(orderTracks(songs, { by: 'rating', direction: 'asc' }).map(track => track.id)).toEqual(['two', 'five', 'none', 'odd'])
  expect([ratingOf(song('x', '9')), ratingOf(song('x', '-1'))]).toEqual([5, 0])
})
