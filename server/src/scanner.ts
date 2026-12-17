import { createHash, randomUUID } from 'node:crypto'
import { open, readdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import { parseFile, selectCover, TimestampFormat, type ICommonTagsResult } from 'music-metadata'
import type { CoverStore } from './covers.ts'
import { transaction } from './db.ts'
import type { TrackTags } from './library.ts'
import type { Root, Roots } from './roots.ts'

export const audioExtensions = new Set(['.mp3', '.m4a', '.aac', '.flac', '.ogg', '.opus', '.wav'])
const coverNames = ['cover', 'folder', 'front', 'album']
const PARALLEL_FILES = 4

export type ScanStatus = { scanning: boolean; checked: number; total: number; finishedAt: number | null; unreadable: number; error: string | null }
/** How the last scan of one library went. */
type Outcome = { unreadable: number; error: string | null }
type KnownTrack = { id: string; path: string; size: number; modified_at: number; fingerprint: string; missing: number }
type FoundFile = { relativePath: string; folderCover: string | null }

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException)?.code

/** List audio files, skipping hidden and Synology system folders, links that could lead outside, and other libraries' folders. */
async function findAudio(root: string, isOther: (folder: string) => Promise<boolean>) {
  const files: FoundFile[] = []
  let unreadable = 0
  const unreadableFolders: string[] = []
  const visit = async (relative: string) => {
    let entries
    try {
      entries = await readdir(path.join(root, relative), { withFileTypes: true })
    } catch (error) {
      if (!relative) throw error
      unreadable += 1
      unreadableFolders.push(relative + path.sep)
      return
    }
    const pictures = entries.filter(entry => entry.isFile() && /\.(jpe?g|png|webp)$/i.test(entry.name))
    const named = coverNames.map(name => pictures.find(entry => path.parse(entry.name).name.toLowerCase() === name)).find(Boolean)
    for (const entry of entries) {
      if (/^[.@#]/.test(entry.name)) continue
      const child = path.join(relative, entry.name)
      if (entry.isDirectory()) { if (!await isOther(path.join(root, child))) await visit(child) }
      else if (entry.isFile() && audioExtensions.has(path.extname(entry.name).toLowerCase())) files.push({ relativePath: child, folderCover: named ? path.join(relative, named.name) : null })
    }
  }
  await visit('')
  return { files, unreadable, unreadableFolders }
}

/** Identify a file by its size and a sample of its audio, so a moved or renamed song is recognised. */
export async function fingerprintFile(file: string, size: number) {
  const sample = Buffer.alloc(Math.min(size, 64 * 1024))
  const handle = await open(file)
  try {
    await handle.read(sample, 0, sample.length, Math.max(0, Math.floor((size - sample.length) / 2)))
  } finally {
    await handle.close()
  }
  return createHash('sha256').update(`${size}:`).update(sample).digest('hex')
}

const text = (value: unknown) => value === undefined || value === null || value === '' ? undefined : String(value).trim() || undefined

/** Timed lyrics are kept as text in the common LRC form: [minutes:seconds]words. */
const lrcTime = (milliseconds: number) => `[${String(Math.floor(milliseconds / 60000)).padStart(2, '0')}:${(milliseconds % 60000 / 1000).toFixed(2).padStart(5, '0')}]`

function toTags(common: ICommonTagsResult, relativePath: string): TrackTags {
  const tags: TrackTags = {
    title: text(common.title) ?? path.parse(relativePath).name.replace(/[_-]/g, ' '),
    artist: text(common.artist) ?? 'Unknown artist',
    album: text(common.album) ?? 'Unknown album',
    albumArtist: text(common.albumArtist),
    year: text(common.date) ?? text(common.year),
    genre: text(common.genres?.join(', ')),
    trackNumber: text(common.trackNumber),
    trackCount: text(common.trackTotal),
    discNumber: text(common.discNumber),
    discCount: text(common.discTotal),
    composer: text(common.composers?.join(', ')),
    notes: text(common.comments?.find(comment => comment.text && !/^itun/i.test(comment.descriptor ?? ''))?.text),
    publisher: text(common.labels?.join(', ')),
    copyright: text(common.copyright),
    language: text(common.language),
    isrc: text(common.isrcs?.[0]),
    mood: text(common.mood),
    bpm: text(common.bpm),
    musicalKey: text(common.key),
    lyrics: text(common.lyrics?.map(lyric => lyric.syncText?.some(line => line.timestamp) && lyric.timeStampFormat === TimestampFormat.milliseconds ? lyric.syncText.map(line => `${lrcTime(line.timestamp ?? 0)}${line.text}`).join('\n') : lyric.text || lyric.syncText?.map(line => line.text).join('\n')).find(Boolean)),
  }
  return Object.fromEntries(Object.entries(tags).filter(([, value]) => value !== undefined)) as TrackTags
}

export function createScanner(db: DatabaseSync, covers: CoverStore, roots: Roots, onError: (error: unknown, file?: string) => void, onFinished: () => void = () => undefined) {
  const status = { scanning: false, checked: 0, total: 0, finishedAt: null as number | null }
  const outcomes = new Map<number | null, Outcome>()
  let running: Promise<void> | null = null
  let stopping = false

  async function readTrack(musicDir: string, file: FoundFile, size: number, folderCovers: Map<string, Promise<string | null>>) {
    const absolute = path.join(musicDir, file.relativePath)
    const fingerprint = await fingerprintFile(absolute, size)
    const { common, format } = await parseFile(absolute, { duration: true })
    const picture = selectCover(common.picture)
    let cover = picture ? await covers.save(picture.data) : null
    if (!cover && file.folderCover) {
      const source = file.folderCover
      if (!folderCovers.has(source)) folderCovers.set(source, readFile(path.join(musicDir, source)).then(data => covers.save(data)).catch(() => null))
      cover = await folderCovers.get(source)!
    }
    return { fingerprint, cover, duration: format.duration ?? 0, tags: toTags(common, file.relativePath) }
  }

  async function scanLibrary(root: Root, outcome: Outcome) {
    const { ownerId, dir: musicDir } = root
    if (ownerId !== null) await roots.realRoot(root)
    const others = new Set((await Promise.all(roots.all().filter(other => other.ownerId !== ownerId).map(other => roots.identity(other.dir)))).filter(id => id !== null))
    const found = await findAudio(musicDir, async folder => others.size > 0 && others.has(await roots.identity(folder) ?? ''))
    const stored = (relative: string) => roots.prefix(ownerId) + relative
    const { files } = found
    const known = new Map((db.prepare('SELECT id, path, size, modified_at, fingerprint, missing FROM tracks WHERE owner_id IS ?').all(ownerId) as KnownTrack[]).map(track => [track.path, track]))
    // An empty folder usually means the drive is not mounted, not that every song was deleted.
    if (!files.length && [...known.values()].some(track => !track.missing)) throw new Error('The music folder is empty. Check that it is connected; your library was left as it was.')

    const present = new Set(files.map(file => stored(file.relativePath)))
    const unreadableFolder = (file: string) => found.unreadableFolders.some(folder => file.startsWith(stored(folder)))
    const moved = new Map<string, KnownTrack[]>()
    for (const track of known.values()) if (!present.has(track.path) && !unreadableFolder(track.path)) moved.set(track.fingerprint, [...(moved.get(track.fingerprint) ?? []), track])

    status.total += files.length
    outcome.unreadable += found.unreadable
    const restore = db.prepare('UPDATE tracks SET missing = 0 WHERE id = ?')
    const update = db.prepare('UPDATE tracks SET path = ?, size = ?, modified_at = ?, fingerprint = ?, missing = 0, duration = ?, cover = ?, tags = ? WHERE id = ?')
    const insert = db.prepare('INSERT INTO tracks (path, size, modified_at, fingerprint, duration, cover, tags, id, added_at, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const folderCovers = new Map<string, Promise<string | null>>()

    let nextFile = 0
    const work = async () => {
      while (nextFile < files.length && !stopping) {
        const file = files[nextFile++]
        try {
          const details = await stat(path.join(musicDir, file.relativePath))
          const modifiedAt = Math.floor(details.mtimeMs)
          const existing = known.get(stored(file.relativePath))
          if (existing && existing.size === details.size && existing.modified_at === modifiedAt) {
            if (existing.missing) restore.run(existing.id)
          } else {
            const track = await readTrack(musicDir, file, details.size, folderCovers)
            const match = existing ?? moved.get(track.fingerprint)?.shift()
            const values = [stored(file.relativePath), details.size, modifiedAt, track.fingerprint, track.duration, track.cover, JSON.stringify(track.tags)] as const
            if (match) update.run(...values, match.id)
            else insert.run(...values, randomUUID(), Date.now(), ownerId)
          }
        } catch (error) {
          // Keep a song we already know; a file that is being copied may be unreadable for a moment.
          if (errorCode(error) !== 'ENOENT') { outcome.unreadable += 1; onError(error, stored(file.relativePath)) }
        }
        status.checked += 1
      }
    }
    await Promise.all(Array.from({ length: PARALLEL_FILES }, work))
    if (stopping) return

    const markMissing = db.prepare('UPDATE tracks SET missing = 1 WHERE id = ?')
    transaction(db, () => {
      for (const { id, path: file } of db.prepare('SELECT id, path FROM tracks WHERE missing = 0 AND owner_id IS ?').all(ownerId) as { id: string; path: string }[]) {
        if (!present.has(file) && !unreadableFolder(file)) markMissing.run(id)
      }
    })
  }

  /** Each library is scanned on its own, so a problem with one folder leaves the others working. */
  async function run() {
    for (const root of roots.all()) {
      if (stopping) return
      const outcome: Outcome = { unreadable: 0, error: null }
      await scanLibrary(root, outcome).catch(error => {
        outcome.error = errorCode(error) === 'ENOENT' ? 'The music folder was not found.'
          : errorCode(error) === 'EACCES' || errorCode(error) === 'EPERM' ? 'Musync is not allowed to read the music folder.'
          : error instanceof Error ? error.message : 'The scan failed.'
        onError(error)
      })
      outcomes.set(root.ownerId, outcome)
    }
    // A folder may have been unlinked while it was being scanned.
    db.prepare('UPDATE tracks SET missing = 1 WHERE owner_id IN (SELECT id FROM users WHERE folder IS NULL)').run()
  }

  const scan = () => {
    if (running) return running
    Object.assign(status, { scanning: true, checked: 0, total: 0 })
    running = run()
      .catch(error => onError(error))
      .finally(() => { running = null; status.scanning = false; status.finishedAt = Date.now(); if (!stopping) onFinished() })
    return running
  }

  /** Scan again even if one is under way, so files that arrived during it are included. */
  const scanNew = async () => { await running; await scan() }

  /** The scan as it concerns the given libraries. */
  const statusFor = (ownerIds: (number | null)[]): ScanStatus => {
    const seen = ownerIds.map(id => outcomes.get(id)).filter(outcome => outcome !== undefined)
    return { ...status, unreadable: seen.reduce((sum, outcome) => sum + outcome.unreadable, 0), error: seen.find(outcome => outcome.error)?.error ?? null }
  }

  return { statusFor, scan, scanNew, stop: async () => { stopping = true; await running } }
}

export type Scanner = ReturnType<typeof createScanner>
