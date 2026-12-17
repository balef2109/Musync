import { setTimeout as wait } from 'node:timers/promises'

type Tag = { name?: string; count?: number }
type Artist = { id?: string; name?: string }
type Recording = { score?: number; tags?: Tag[]; 'artist-credit'?: { name?: string; artist?: Artist }[] }

const SECOND = 1000
const plain = (value: string) => value.toLocaleLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
/** "Song (feat. Someone) [Remastered]" is listed as "Song". */
const mainTitle = (title: string) => title.replace(/\s*[([].*$/, '').replace(/\s+-\s+.*$/, '').trim() || title
const quote = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`
const byCount = (tags: Tag[] = []) => [...tags].filter(tag => tag.name && (tag.count ?? 0) > 0).sort((a, b) => b.count! - a.count!).map(tag => tag.name!.toLocaleLowerCase())
const display = (genre: string) => genre.replace(/(^|[\s-])(\p{L})/gu, (_, before: string, letter: string) => before + letter.toLocaleUpperCase()).replace(/\bR&b\b/gi, 'R&B').replace(/\bEdm\b/g, 'EDM')

/** Looks up genres on MusicBrainz, which allows one request a second. */
export function createGenreLookup(signal: AbortSignal, fetchJson: typeof fetch = fetch) {
  const artists = new Map<string, string[]>()
  let nextRequestAt = 0
  const request = async <T>(path: string) => {
    for (let attempt = 1; ; attempt += 1) {
      await wait(Math.max(0, nextRequestAt - Date.now()), undefined, { signal })
      nextRequestAt = Date.now() + 1.1 * SECOND
      const response = await fetchJson(`https://musicbrainz.org/ws/2/${path}`, { headers: { 'User-Agent': 'Musync/0.1 (self-hosted music server)', Accept: 'application/json' }, signal: AbortSignal.any([signal, AbortSignal.timeout(20 * SECOND)]) })
      if (response.ok) return await response.json() as T
      // Its search is shared by everyone and often briefly busy, so wait a little longer each time.
      if (response.status !== 503 || attempt === 6) throw new Error(`MusicBrainz returned ${response.status}`)
      nextRequestAt = Date.now() + Math.max(Number(response.headers.get('retry-after')) || 0, 2 ** attempt) * SECOND
    }
  }

  /** Up to three genres for a song, or null if it is not listed. Throws if the lookup itself failed. */
  return async (title: string, artist: string): Promise<string | null> => {
    const query = `recording:${quote(mainTitle(title))} AND artist:${quote(artist)}`
    const { recordings = [] } = await request<{ recordings?: Recording[] }>(`recording/?${new URLSearchParams({ query, fmt: 'json', limit: '5' })}`)
    const wanted = ` ${plain(artist)} `
    const credited = (recording: Recording) => recording['artist-credit']?.find(credit => {
      const name = plain(credit.artist?.name || credit.name || '')
      return name && (wanted.includes(` ${name} `) || ` ${name} `.includes(wanted))
    })?.artist
    const matches = recordings.filter(recording => (recording.score ?? 0) >= 85 && credited(recording)?.id)
    if (!matches.length) return null
    const id = credited(matches[0])!.id!
    if (!artists.has(id)) artists.set(id, byCount((await request<{ genres?: Tag[] }>(`artist/${encodeURIComponent(id)}?inc=genres&fmt=json`)).genres))
    const usual = artists.get(id)!
    // A song's own tags can be anything, so only those that are also the artist's genres count.
    const own = byCount(matches.flatMap(recording => recording.tags ?? [])).filter(tag => usual.includes(tag))
    return [...new Set([...own, ...usual])].slice(0, 3).map(display).join(', ') || null
  }
}
