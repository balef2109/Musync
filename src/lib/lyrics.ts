import type { Track } from '../types'

export type LyricLine = { time: number | null; text: string }

// A repeated line can carry several times.
const STAMPS = /^(?:\s*\[\d+:\d{1,2}(?:[.:]\d+)?\])+ ?/
const STAMP = /\[(\d+):(\d{1,2})(?:[.:](\d+))?\]/g
const DETAIL = /^\s*\[(ar|al|ti|au|by|offset|length|re|ve):.*\]\s*$/i
const NEW_LINE = /\r\n|\r|\n/
const stampsOf = (line: string) => STAMPS.exec(line)?.[0] ?? ''
const timesOf = (stamps: string) => [...stamps.matchAll(STAMP)].map(([, minutes, seconds, fraction]) => Number(minutes) * 60 + Number(seconds) + Number(`0.${fraction || 0}`))

/** Read plain lyrics, or timed ones in the common LRC form: [minutes:seconds]words. */
export function parseLyrics(text: string): LyricLine[] {
  const lines: LyricLine[] = []
  for (const line of text.split(NEW_LINE)) {
    if (DETAIL.test(line)) continue
    const stamps = stampsOf(line)
    const words = line.slice(stamps.length).trim()
    const times = timesOf(stamps)
    if (times.length) lines.push(...times.map(time => ({ time, text: words })))
    else lines.push({ time: null, text: words })
  }
  if (!lines.some(line => line.time !== null)) return lines
  return lines.filter(line => line.time !== null).sort((a, b) => a.time! - b.time!)
}

/** The line being sung, or -1 before the first one and for lyrics without times. */
export const currentLine = (lines: LyricLine[], seconds: number) => lines.findLastIndex(line => line.time !== null && line.time <= seconds + 0.2)

export const hasTimes = (text: string) => text.split(NEW_LINE).some(line => stampsOf(line))

/** Timed lyrics as people read them: only the words. */
export const hideTimes = (text: string) => hasTimes(text) ? text.split(NEW_LINE).filter(line => !DETAIL.test(line)).map(line => line.slice(stampsOf(line).length)).join('\n') : text

const stamp = (seconds: number) => `[${String(Math.floor(seconds / 60)).padStart(2, '0')}:${(seconds % 60).toFixed(2).padStart(5, '0')}] `

/** Put the hidden times back after the words were edited, so the lyrics still follow the song. */
export function restoreTimes(timed: string, words: string): string {
  if (hasTimes(words) || !hasTimes(timed)) return words
  if (words === hideTimes(timed)) return timed
  const lines = timed.split(NEW_LINE)
  const details = lines.filter(line => DETAIL.test(line))
  const before = lines.filter(line => !DETAIL.test(line)).map(line => ({ stamps: stampsOf(line), words: line.slice(stampsOf(line).length) }))
  const after = words.split(NEW_LINE)

  // The longest run of lines that both versions share.
  const shared = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1))
  for (let i = before.length - 1; i >= 0; i--) for (let j = after.length - 1; j >= 0; j--) shared[i][j] = before[i].words === after[j] ? shared[i + 1][j + 1] + 1 : Math.max(shared[i + 1][j], shared[i][j + 1])

  const stamps = after.map(() => '')
  let kept = false
  let i = 0, j = 0, fromI = 0, fromJ = 0
  const closeGap = () => { if (i - fromI === j - fromJ) for (; fromI < i; fromI++, fromJ++) stamps[fromJ] = before[fromI].stamps }
  while (i < before.length && j < after.length) {
    if (before[i].words === after[j]) {
      closeGap()
      stamps[j] = before[i].stamps
      kept ||= Boolean(after[j].trim())
      fromI = ++i
      fromJ = ++j
    } else if (shared[i + 1][j] >= shared[i][j + 1]) i++
    else j++
  }
  i = before.length
  j = after.length
  closeGap()
  // Nothing in common: these are other lyrics, and the old times would be wrong.
  if (!kept && before.length !== after.length) return words

  // A new line gets a time between its neighbors, because timed lyrics leave out lines without one.
  for (let at = 0; at < after.length; at++) {
    if (stamps[at] || !after[at].trim()) continue
    const start = at ? timesOf(stamps.slice(0, at).findLast(Boolean) ?? '').at(-1) ?? 0 : 0
    const next = stamps.findIndex((value, index) => index > at && Boolean(value))
    const end = next < 0 ? start : timesOf(stamps[next])[0]
    const waiting = after.slice(at, next < 0 ? undefined : next).filter((line, index) => line.trim() && !stamps[at + index]).length
    stamps[at] = stamp(end > start ? start + (end - start) / (waiting + 1) : start)
  }
  return [...details, ...after.map((line, index) => stamps[index] + line)].join('\n')
}

type LrclibSong = { trackName: string; artistName: string; duration: number; instrumental: boolean; plainLyrics: string | null; syncedLyrics: string | null }
/** A name without capitals, punctuation or remarks in brackets, for comparing. */
export const simplify = (value: string) => value.normalize('NFKD').toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^\p{L}\p{N}]/gu, '')

async function ask<T>(path: string, query: Record<string, string>): Promise<T | null> {
  const response = await fetch(`https://lrclib.net/api/${path}?${new URLSearchParams(query)}`, { signal: AbortSignal.timeout(20_000) })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`LRCLIB returned an error (${response.status}).`)
  return await response.json() as T
}

/** Look a song up on LRCLIB. Only called when someone asks for lyrics. */
export async function findLyrics(track: Pick<Track, 'title' | 'artist' | 'album' | 'duration'>): Promise<{ lyrics: string } | { instrumental: true } | null> {
  const song = { track_name: track.title, artist_name: track.artist }
  const seconds = Math.round(track.duration)
  let match = seconds ? await ask<LrclibSong>('get', { ...song, album_name: track.album, duration: String(seconds) }) : null
  if (!match) {
    // Album names often differ, so accept the same song by the same artist at about the same length.
    const results = await ask<LrclibSong[]>('search', song) ?? []
    const close = results.filter(result => simplify(result.trackName) === simplify(track.title) && simplify(result.artistName) === simplify(track.artist) && (!seconds || Math.abs(result.duration - seconds) <= 4))
    match = close.find(result => result.syncedLyrics) ?? close.find(result => result.plainLyrics) ?? close[0] ?? null
  }
  if (!match) return null
  const lyrics = match.syncedLyrics || match.plainLyrics
  return lyrics ? { lyrics } : match.instrumental ? { instrumental: true } : null
}
