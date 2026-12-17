import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findAlbumMetadata, findOnReleases } from './metadata'

const release = (title: string, date: string, format: string, tracks: Array<[string, number]>, status = 'Official') => ({ title, date, status, media: [{ position: 1, format, 'track-count': tracks.length, tracks: tracks.map(([name, seconds], index) => ({ title: name, position: index + 1, length: seconds * 1000 })) }] })

describe('finding a song on an album', () => {
  it('prefers the first official release that is not on vinyl', () => {
    const releases = [release('Vinyl', '2001-01-01', '12" Vinyl', [['Zebra', 100]]), release('Later', '2005', 'CD', [['Zebra', 100]]), release('Copy', '2000', 'CD', [['Zebra', 100]], 'Bootleg'), release('First', '2001-02-01', 'CD', [['Lion', 90], ['Zebra', 100]])]
    expect(findOnReleases(releases, { title: 'Zebra', duration: 101 })).toMatchObject({ release: { title: 'First' }, track: { position: 2 } })
  })
  it('reads titles that come from file names, and tells versions apart by length', () => {
    const releases = [release('A', '2001', 'CD', [['Mind', 60], ['Peace of Mind', 200], ['Peace of Mind (live)', 320]])]
    expect(findOnReleases(releases, { title: 'ANN - Peace Of Mind (Official Video)', duration: 318 })?.track.position).toBe(3)
    expect(findOnReleases(releases, { title: 'ANN - Peace Of Mind (Official Video)', duration: 0 })?.track.position).toBe(2)
    expect(findOnReleases(releases, { title: 'Giraffe', duration: 200 })).toBeNull()
  })
})

describe('album details', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
  const lookUp = async () => {
    const result = findAlbumMetadata('id', { title: 'Lion', duration: 1 }).catch((error: Error) => error)
    await vi.runAllTimersAsync()
    return result
  }
  it('asks again when MusicBrainz is busy, but not forever', async () => {
    let refusals = 2
    vi.stubGlobal('fetch', async () => refusals-- > 0 ? new Response('', { status: 503 }) : Response.json({ title: 'A' }))
    expect(await lookUp()).toMatchObject({ metadata: { album: 'A' } })
    refusals = 99
    expect(String(await lookUp())).toContain('busy')
  })
  it('leaves the song out when it is not on the album', async () => {
    vi.stubGlobal('fetch', async (url: string) => Response.json(url.includes('/release-group/') ? { title: 'A', 'first-release-date': '2001', 'artist-credit': [{ name: 'Ann', joinphrase: ' & ' }, { name: 'Bo' }], genres: [{ name: 'folk', count: 1 }, { name: 'rock', count: 3 }] } : { releases: [release('A', '2001', 'CD', [['Zebra', 100]])] }))
    expect(await lookUp()).toEqual({ hasSong: false, metadata: { album: 'A', albumArtist: 'Ann & Bo', year: '2001', genre: 'rock' } })
  })
})
