import path from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { setTimeout as wait } from 'node:timers/promises'
import { Worker } from 'node:worker_threads'
import { measurable } from './audio.ts'
import { createGenreLookup } from './genres.ts'
import { hasUsefulGenre, type TrackTags } from './library.ts'
import type { Measurements } from './measure.ts'
import type { Roots } from './roots.ts'

/** Raise this when the measurements improve, so every song is measured again. */
const VERSION = 3
const SONG_TIMEOUT = 5 * 60 * 1000
const LOOK_AGAIN_AFTER = 30 * 24 * 60 * 60 * 1000

export type TaggingStatus = { measuring: number; findingGenres: number; tagged: number; problem: string | null }
/** `broken` means measuring itself stopped working, which says nothing about the song. */
type Reply = { result?: Measurements; error?: string; code?: string; broken?: boolean }
type SongToMeasure = { id: string; path: string; duration: number; fingerprint: string }
type SongToLookUp = { id: string; title: string; artist: string; key: string }

/** Fills in missing speed, key, energy and genre in the background. Nothing here changes a music file or the owner's edits. */
export function createTagger(db: DatabaseSync, roots: Roots, genresEnabled: () => boolean, onError: (error: unknown, file?: string) => void, fetchJson?: typeof fetch) {
  const status: TaggingStatus = { measuring: 0, findingGenres: 0, tagged: 0, problem: null }
  const stopping = new AbortController()
  const lookUp = createGenreLookup(stopping.signal, fetchJson)
  let worker: Worker | null = null
  let running: Promise<void> | null = null
  let again = false

  const toMeasure = () => (db.prepare(`SELECT tracks.id, path, duration, tracks.fingerprint FROM tracks LEFT JOIN track_analysis ON track_id = tracks.id
    WHERE missing = 0 AND (track_analysis.fingerprint IS NOT tracks.fingerprint OR version IS NOT ?) ORDER BY added_at DESC, path`).all(VERSION) as SongToMeasure[]).filter(song => measurable.has(path.extname(song.path).toLowerCase()))

  const toLookUp = () => (db.prepare(`SELECT tracks.id, tracks.tags, track_edits.tags AS edited, genre, genre_key, genre_checked_at FROM tracks
    LEFT JOIN track_edits ON track_edits.track_id = tracks.id LEFT JOIN track_genres ON track_genres.track_id = tracks.id WHERE missing = 0 ORDER BY added_at DESC, path`)
    .all() as { id: string; tags: string; edited: string | null; genre: string | null; genre_key: string | null; genre_checked_at: number | null }[]).flatMap((row): SongToLookUp[] => {
      const tags = { ...JSON.parse(row.tags) as TrackTags, ...JSON.parse(row.edited ?? '{}') as TrackTags }
      const title = tags.title?.trim()
      const artist = tags.artist?.trim()
      if (hasUsefulGenre(tags.genre) || !title || !artist || /^(unknown|various) artists?$/i.test(artist)) return []
      const key = `${artist}\n${title}`.toLocaleLowerCase()
      if (row.genre_key === key && (row.genre || (row.genre_checked_at ?? 0) > Date.now() - LOOK_AGAIN_AFTER)) return []
      return [{ id: row.id, title, artist, key }]
    })

  /** Measuring runs on its own thread so it never holds up playback. */
  const measure = (song: SongToMeasure) => new Promise<Reply>(resolve => {
    const current = worker ??= new Worker(new URL('./measure-worker.ts', import.meta.url))
    const finish = (reply: Reply, broken = false) => {
      clearTimeout(timer)
      // Remove only our own listeners; Node keeps some of its own on a worker.
      current.off('message', onMessage).off('error', onFailure).off('exit', onExit)
      if (broken) { current.on('error', () => undefined); void current.terminate(); worker = null }
      resolve(reply)
    }
    // In development Node sends messages of its own, so only an answer about this song counts.
    const onMessage = (reply: Reply & { id?: string }) => { if (reply?.id === song.id) finish(reply) }
    const onFailure = (error: Error) => finish({ error: error.message, broken: true }, true)
    const onExit = () => finish({ error: 'Measuring stopped', broken: true }, true)
    const timer = setTimeout(() => finish({ error: 'Measuring took too long' }, true), SONG_TIMEOUT)
    current.on('message', onMessage).on('error', onFailure).on('exit', onExit)
    current.postMessage({ id: song.id, file: roots.absolute(song.path), duration: song.duration })
  })

  async function measureAll() {
    const songs = toMeasure()
    const save = db.prepare(`INSERT INTO track_analysis (track_id, fingerprint, version, bpm, musical_key, energy) SELECT id, ?, ?, ?, ?, ? FROM tracks WHERE id = ?
      ON CONFLICT (track_id) DO UPDATE SET fingerprint = excluded.fingerprint, version = excluded.version, bpm = excluded.bpm, musical_key = excluded.musical_key, energy = excluded.energy`)
    let breakdowns = 0
    for (const [index, song] of songs.entries()) {
      status.measuring = songs.length - index
      const started = Date.now()
      const { result, error, code, broken } = await measure(song)
      if (stopping.signal.aborted) return
      if (error) onError(new Error(error), song.path)
      // With a file code the drive or file is unavailable, so try again after the next scan. Otherwise the song itself is the problem.
      breakdowns = broken ? breakdowns + 1 : 0
      if (breakdowns === 3) { status.problem = 'Musync could not listen to your songs. It will try again after the next scan; the server log has the details.'; return }
      if (!code && !broken) {
        save.run(song.fingerprint, VERSION, result?.bpm ?? null, result?.key ?? null, result?.energy ?? null, song.id)
        status.tagged += 1
      }
      // Rest as long as the work took, leaving the processor free for everything else.
      await wait(Math.min(10_000, Date.now() - started), undefined, { signal: stopping.signal })
    }
  }

  async function findGenres() {
    if (!genresEnabled()) return
    const songs = toLookUp()
    const save = db.prepare(`INSERT INTO track_genres (track_id, genre, genre_key, genre_checked_at) SELECT id, ?, ?, ? FROM tracks WHERE id = ?
      ON CONFLICT (track_id) DO UPDATE SET genre = excluded.genre, genre_key = excluded.genre_key, genre_checked_at = excluded.genre_checked_at`)
    let failures = 0
    for (const [index, song] of songs.entries()) {
      if (!genresEnabled()) return
      status.findingGenres = songs.length - index
      try {
        const genre = await lookUp(song.title, song.artist)
        if (stopping.signal.aborted) return
        save.run(genre, song.key, Date.now(), song.id)
        if (genre) status.tagged += 1
        failures = 0
      } catch (error) {
        if (stopping.signal.aborted) return
        failures += 1
        onError(error)
        if (failures === 3) { status.problem = 'MusicBrainz could not be reached. Musync will try again after the next scan.'; return }
        await wait(5000 * failures, undefined, { signal: stopping.signal })
      }
    }
  }

  async function run() {
    do {
      again = false
      status.problem = null
      const ignoreStop = (error: unknown) => { if (!stopping.signal.aborted) onError(error) }
      await Promise.all([
        measureAll().catch(ignoreStop).finally(() => { status.measuring = 0 }),
        findGenres().catch(ignoreStop).finally(() => { status.findingGenres = 0 }),
      ])
    } while (again && !stopping.signal.aborted)
    void worker?.terminate()
    worker = null
  }

  return {
    status,
    /** Start on anything that still needs details, or look again once the current pass ends. */
    start() {
      if (stopping.signal.aborted) return Promise.resolve()
      if (running) { again = true; return running }
      running = run().finally(() => { running = null })
      return running
    },
    async stop() {
      stopping.abort()
      await worker?.terminate()
      await running
    },
  }
}
