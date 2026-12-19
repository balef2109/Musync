import { describe, expect, it } from 'vitest'
import type { Track } from '../types'
import { orderTracks, reconcileNasTracks, removeLegacyDemo, replaceIds, restoreIds } from './library'

const track = (id: string, extra: Partial<Track> = {}): Track => ({ id, title: id, artist: 'A', album: 'B', duration: 1, cover: '', ...extra })
const ids = (tracks: Track[]) => tracks.map(item => item.id)

describe('library', () => {
  it('orders albums by disc, then track number, then title', () => {
    const tracks = [track('z'), track('d2', { discNumber: '2', trackNumber: '1' }), track('t10', { trackNumber: '10/12' }), track('t2', { trackNumber: '2', discNumber: '1' })]
    expect(ids(orderTracks(tracks, { by: 'album' }))).toEqual(['t2', 't10', 'z', 'd2'])
  })
  it('keeps IDs and local files when the NAS is synced again', () => {
    const file = new Blob(['x'])
    const existing = [track('nas-old', { source: 'nas', remoteId: '7' }), track('local-1', { source: 'nas', remoteId: '7', file, addedAt: 5 }), track('other')]
    const { tracks, replacedIds } = reconcileNasTracks([track('nas-7-url', { source: 'nas', remoteId: '7', title: 'New' }), track('nas-8-url', { source: 'nas', remoteId: '8' })], existing)
    expect(ids(tracks)).toEqual(['local-1', 'nas-8-url'])
    expect(tracks[0]).toMatchObject({ title: 'New', file, addedAt: 5 })
    expect(replaceIds(['nas-old', 'other', 'local-1'], replacedIds)).toEqual(['local-1', 'other'])
  })
  it('clears old demo references but keeps the user’s own songs and playlists', () => {
    const result = removeLegacyDemo(['1', '3', 'mine'], [
      { id: 'p1', name: 'Late night drive', trackIds: ['1', '3', '6'] },
      { id: 'p2', name: 'Focus mode', trackIds: ['2', 'mine'] },
      { id: 'p3', name: 'Empty on purpose', trackIds: [] },
    ], new Set(['3', 'mine']))
    expect(result.favorites).toEqual(['3', 'mine'])
    expect(result.playlists.map(item => [item.name, item.trackIds])).toEqual([['Late night drive', ['3']], ['Focus mode', ['mine']], ['Empty on purpose', []]])
  })
})

describe('undoing a removal', () => {
  it('puts songs back in their old places', () => {
    expect(restoreIds(['b', 'd'], ['a', 'b', 'c', 'd', 'e'], ['a', 'c', 'e'])).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(restoreIds([], ['a', 'b'], ['a', 'b'])).toEqual(['a', 'b'])
  })
  it('keeps changes made since', () => {
    expect(restoreIds(['c', 'a', 'new'], ['a', 'b', 'c'], ['b'])).toEqual(['c', 'a', 'b', 'new'])
    expect(restoreIds(['a', 'b'], ['a', 'b'], ['b'])).toEqual(['a', 'b'])
  })
})
