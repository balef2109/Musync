import { expect, it } from 'vitest'
import { findChanges } from './sync'

it('sends only what changed', () => {
  const kept = { id: 'a', name: 'Kept', trackIds: ['1', '2'] }
  const before = { favorites: ['1', '2'], playlists: [kept, { id: 'b', name: 'Reordered', trackIds: ['1', '2'] }, { id: 'c', name: 'Gone', trackIds: [] }] }
  const after = { favorites: ['2', '3'], playlists: [{ ...kept, trackIds: ['1', '2'] }, { id: 'b', name: 'Reordered', trackIds: ['2', '1'] }, { id: 'd', name: 'New', trackIds: [] }] }
  expect(findChanges(before, before)).toEqual([])
  expect(findChanges(before, after)).toEqual([
    { type: 'favorite', id: '3', favorite: true },
    { type: 'favorite', id: '1', favorite: false },
    { type: 'savePlaylist', playlist: after.playlists[1] },
    { type: 'savePlaylist', playlist: after.playlists[2] },
    { type: 'deletePlaylist', id: 'c' },
  ])
})
