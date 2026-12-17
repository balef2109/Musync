import type { ArtworkResult, Track } from '../types'
import { simplify } from './lyrics'

export type MetadataMatch = Partial<Pick<Track, 'title' | 'artist' | 'albumArtist' | 'album' | 'year' | 'genre' | 'composer' | 'trackNumber' | 'trackCount' | 'discNumber' | 'discCount' | 'notes'>>

let lastMusicBrainzRequestAt = 0
export async function musicBrainzFetch(url: string): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    const wait = 1100 - (Date.now() - lastMusicBrainzRequestAt)
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait))
    lastMusicBrainzRequestAt = Date.now()
    const response = await fetch(url)
    // When it is busy it turns away requests at random, so the same one often works a moment later.
    if (response.status !== 503 || attempt === 5) return response
  }
}

const musicBrainzError = (status: number) => new Error(status === 503 ? 'MusicBrainz is busy. Try again in a moment.' : `MusicBrainz returned an error (${status}).`)

export async function findMetadataMatch(track: Track): Promise<MetadataMatch | null> {
  const title = track.title.trim()
  if (!title) return null
  const quote = (value: string) => `"${value.replaceAll('"', '\\"')}"`
  const query = [`recording:${quote(title)}`, track.artist.trim() && !/^unknown artist$/i.test(track.artist.trim()) ? `artist:${quote(track.artist.trim())}` : ''].filter(Boolean).join(' AND ')
  const params = new URLSearchParams({ query, fmt: 'json', limit: '3' })
  const response = await musicBrainzFetch(`https://musicbrainz.org/ws/2/recording/?${params}`)
  if (!response.ok) throw musicBrainzError(response.status)
  const data = await response.json() as { recordings?: Array<{ id: string; title?: string; score?: number }> }
  const match = data.recordings?.find(recording => (recording.score ?? 0) >= 85)
  if (!match) return null
  const detailParams = new URLSearchParams({ fmt: 'json', inc: 'artist-credits+releases+tags+genres+artist-rels+work-rels' })
  const detailResponse = await musicBrainzFetch(`https://musicbrainz.org/ws/2/recording/${encodeURIComponent(match.id)}?${detailParams}`)
  if (!detailResponse.ok) throw musicBrainzError(detailResponse.status)
  const detail = await detailResponse.json() as {
    title?: string
    'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>
    'first-release-date'?: string
    releases?: Array<{ id?: string; title?: string; date?: string }>
    tags?: Array<{ name?: string; count?: number }>
    genres?: Array<{ name?: string; count?: number }>
    relations?: Array<{ type?: string; artist?: { name?: string } }>
  }
  const albumHint = !isMissingMetadata(track.album) ? track.album.trim().toLocaleLowerCase() : ''
  const releases = [...(detail.releases || [])].sort((a, b) => {
    const aMatch = albumHint && a.title?.toLocaleLowerCase() === albumHint ? 1 : 0
    const bMatch = albumHint && b.title?.toLocaleLowerCase() === albumHint ? 1 : 0
    return bMatch - aMatch || (a.date || '9999').localeCompare(b.date || '9999')
  })
  const release = releases.find(item => item.title)
  let trackNumber: string | undefined
  let trackCount: string | undefined
  let discNumber: string | undefined
  let discCount: string | undefined
  let albumArtist: string | undefined
  if (release?.id) {
    const releaseParams = new URLSearchParams({ fmt: 'json', inc: 'artist-credits+media+recordings' })
    const releaseResponse = await musicBrainzFetch(`https://musicbrainz.org/ws/2/release/${encodeURIComponent(release.id)}?${releaseParams}`)
    if (releaseResponse.ok) {
      const releaseDetail = await releaseResponse.json() as { 'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>; media?: Array<{ position?: number; 'track-count'?: number; tracks?: Array<{ id?: string; number?: string; recording?: { id?: string } }> }> }
      albumArtist = releaseDetail['artist-credit']?.map(credit => credit.name || credit.artist?.name).filter(Boolean).join(', ')
      discCount = releaseDetail.media?.length ? String(releaseDetail.media.length) : undefined
      for (const medium of releaseDetail.media || []) {
        const recordingTrack = medium.tracks?.find(item => item.recording?.id === match.id)
        if (recordingTrack) {
          trackNumber = recordingTrack.number?.split('/')[0]
          trackCount = String(medium['track-count'] || medium.tracks?.length || '') || undefined
          discNumber = medium.position ? String(medium.position) : undefined
          break
        }
      }
    }
  }
  const artist = detail['artist-credit']?.map(credit => credit.name || credit.artist?.name).filter(Boolean).join(', ')
  const tags = [...(detail.genres || []), ...(detail.tags || [])].sort((a, b) => (b.count || 0) - (a.count || 0))
  const genre = tags[0]?.name
  const composer = detail.relations?.find(relation => /composer/i.test(relation.type || ''))?.artist?.name
  return { title: detail.title || match.title, artist, albumArtist, album: release?.title, year: release?.date || detail['first-release-date'], genre, composer, trackNumber, trackCount, discNumber, discCount }
}

type Credit = { name?: string; joinphrase?: string; artist?: { name?: string } }
type Named = { name?: string; count?: number }
type ReleaseTrack = { title: string; position?: number; length?: number | null; 'artist-credit'?: Credit[]; recording?: { id?: string; title?: string; length?: number | null } }
type Release = { title?: string; date?: string; status?: string; 'artist-credit'?: Credit[]; media?: Array<{ position?: number; format?: string; 'track-count'?: number; tracks?: ReleaseTrack[] }> }

const creditedNames = (credits?: Credit[]) => credits?.map(credit => `${credit.name || credit.artist?.name || ''}${credit.joinphrase || ''}`).join('').trim() || undefined
const mostUsed = (names?: Named[]) => [...names ?? []].sort((a, b) => (b.count || 0) - (a.count || 0))[0]?.name

/** Find a song on the track lists of an album's releases, and the release to take its details from. */
export function findOnReleases(releases: Release[], song: { title: string; duration: number }) {
  const wanted = simplify(song.title)
  const candidates = releases.flatMap(release => (release.media ?? []).flatMap(medium => (medium.tracks ?? []).flatMap(track => {
    const name = simplify(track.title)
    // File names often carry the artist too, such as "Artist - Title".
    const likeness = !name || !wanted ? 0 : name === wanted ? 3 : name.length >= 4 && wanted.includes(name) ? 2 : wanted.length >= 4 && name.includes(wanted) ? 1 : 0
    const length = (track.length ?? track.recording?.length ?? 0) / 1000
    const isOtherLength = Boolean(length && song.duration) && Math.abs(length - song.duration) > 5
    return likeness ? [{ release, medium, track, order: [-likeness, likeness === 2 ? -name.length : 0, Number(isOtherLength), Number(release.status !== 'Official'), Number(/vinyl|cassette/i.test(medium.format ?? ''))] }] : []
  })))
  // A bare year says less than a full date.
  const date = (release: Release) => (release.date || '9999').padEnd(10, '~')
  return candidates.sort((a, b) => {
    const difference = a.order.findIndex((value, index) => value !== b.order[index])
    return difference >= 0 ? a.order[difference] - b.order[difference] : date(a.release).localeCompare(date(b.release))
  })[0] ?? null
}

/** The details of a song as they are on one album. Without the song, only those of the album itself. */
export async function findAlbumMetadata(albumId: string, song: { title: string; duration: number }): Promise<{ metadata: MetadataMatch; hasSong: boolean }> {
  const ask = async <T>(path: string): Promise<T> => {
    const response = await musicBrainzFetch(`https://musicbrainz.org/ws/2/${path}&fmt=json`)
    if (!response.ok) throw musicBrainzError(response.status)
    return await response.json() as T
  }
  const id = encodeURIComponent(albumId)
  const album = await ask<{ title?: string; 'first-release-date'?: string; 'artist-credit'?: Credit[]; genres?: Named[]; tags?: Named[] }>(`release-group/${id}?inc=artist-credits+genres+tags`)
  const { releases = [] } = await ask<{ releases?: Release[] }>(`release?release-group=${id}&inc=recordings+artist-credits+media&limit=100`)
  const match = findOnReleases(releases, song)
  const genre = mostUsed(album.genres) ?? mostUsed(album.tags)
  const albumArtist = creditedNames(album['artist-credit'])
  const year = album['first-release-date'] || undefined
  if (!match) return { metadata: { album: album.title, albumArtist, year, genre }, hasSong: false }

  const { release, medium, track } = match
  type Relation = { type?: string; artist?: { name?: string }; work?: { relations?: Relation[] } }
  // The composer is a bonus, so the rest still shows without it.
  const recording = track.recording?.id ? await ask<{ genres?: Named[]; relations?: Relation[] }>(`recording/${encodeURIComponent(track.recording.id)}?inc=genres+artist-rels+work-rels+work-level-rels`).catch(() => null) : null
  const people = [...recording?.relations ?? [], ...recording?.relations?.flatMap(relation => relation.work?.relations ?? []) ?? []]
  const named = (type: string) => [...new Set(people.filter(person => person.type === type).flatMap(person => person.artist?.name ?? []))].join(', ')
  return { hasSong: true, metadata: {
    title: track.title, artist: creditedNames(track['artist-credit']), album: release.title || album.title, albumArtist: creditedNames(release['artist-credit']) ?? albumArtist,
    year: release.date || year, genre: mostUsed(recording?.genres) ?? genre, composer: named('composer') || named('writer') || undefined,
    trackNumber: track.position ? String(track.position) : undefined, trackCount: medium['track-count'] ? String(medium['track-count']) : undefined,
    discNumber: medium.position ? String(medium.position) : undefined, discCount: String(release.media!.length),
  } }
}

export const isMissingMetadata = (value?: string) => !value?.trim() || ['unknown artist', 'unknown album', 'nas library', 'unknown title'].includes(value.trim().toLowerCase())
export const splitTagPosition = (value?: string) => {
  const [position = '', total = ''] = (value || '').split('/', 2)
  return { position: position.trim(), total: total.trim() }
}

export async function searchAlbumArtwork(query: string): Promise<ArtworkResult[]> {
  const params = new URLSearchParams({ query, fmt: 'json', limit: '8' })
  const response = await musicBrainzFetch(`https://musicbrainz.org/ws/2/release-group/?${params}`)
  if (!response.ok) throw musicBrainzError(response.status)
  const data = await response.json() as { 'release-groups'?: Array<{ id: string; title: string; 'primary-type'?: string; 'first-release-date'?: string; 'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }> }> }
  return (data['release-groups'] || []).map(item => ({
    id: item.id, title: item.title,
    artist: item['artist-credit']?.map(credit => credit.name || credit.artist?.name).filter(Boolean).join(', ') || 'Unknown artist',
    cover: `https://coverartarchive.org/release-group/${item.id}/front-250`,
    kind: [item['primary-type'], item['first-release-date']?.slice(0, 4)].filter(Boolean).join(', '),
  }))
}

export async function searchArtistPhotos(query: string, artist: string): Promise<ArtworkResult[]> {
  const params = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: `${query} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '8', prop: 'imageinfo', iiprop: 'url', iiurlwidth: '360' })
  const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`)
  if (!response.ok) throw new Error(`Image search returned ${response.status}`)
  const data = await response.json() as { query?: { pages?: Record<string, { title?: string; imageinfo?: Array<{ thumburl?: string; url?: string }> }> } }
  return Object.values(data.query?.pages || {}).flatMap((page, index) => {
    const url = page.imageinfo?.[0]?.thumburl || page.imageinfo?.[0]?.url
    return url ? [{ id: `${page.title || query}-${index}`, title: (page.title || query).replace(/^File:/, '').replaceAll('_', ' '), artist, cover: url }] : []
  })
}

export async function findWikipediaPhoto(artist: string): Promise<{ url: string; pageTitle: string } | null> {
  const params = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrsearch: artist, gsrnamespace: '0', gsrlimit: '1', prop: 'pageimages', piprop: 'thumbnail', pithumbsize: '500', pilicense: 'free' })
  const data = await (await fetch(`https://en.wikipedia.org/w/api.php?${params}`)).json() as { query?: { pages?: Record<string, { title?: string; thumbnail?: { source?: string } }> } }
  const page = Object.values(data.query?.pages || {})[0]
  return page?.thumbnail?.source ? { url: page.thumbnail.source, pageTitle: page.title || artist } : null
}
