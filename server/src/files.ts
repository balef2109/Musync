import { open, readFile, rename, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { readMp3Tags, writeMp3Tags, type AudioTags } from '../../src/lib/tags.ts'
import type { Roots } from './roots.ts'
import { fingerprintFile } from './scanner.ts'

class FileError extends Error {}

export function describeFileError(error: unknown) {
  if (error instanceof FileError) return error.message
  if ((error as { statusCode?: number })?.statusCode === 403) return (error as Error).message
  const code = (error as NodeJS.ErrnoException)?.code ?? ''
  if (['EACCES', 'EPERM', 'EROFS'].includes(code)) return 'Musync is not allowed to change files in the music folder.'
  if (code === 'ENOSPC') return 'The drive with your music is full.'
  return 'Some music files could not be changed.'
}

/** The only place where Musync changes or deletes existing music files. */
export function createMusicFiles(roots: Roots) {
  return {
    /** Write tags into an MP3. The original is replaced only once a complete, checked copy exists. */
    async writeTags(relative: string, changes: AudioTags) {
      if (path.extname(relative).toLowerCase() !== '.mp3') throw new FileError('Only MP3 files can be changed.')
      const file = await roots.locate(relative)
      const before = await stat(file)
      const original = new Blob([new Uint8Array(await readFile(file))])
      const updated = await writeMp3Tags(original, changes).catch(() => { throw new FileError('Some files have tags that cannot be rewritten safely.') })
      const written = await readMp3Tags(updated)
      if (changes.title !== undefined && (written.title ?? '') !== changes.title.trim()) throw new FileError('Some files have tags that cannot be rewritten safely.')

      const temporary = path.join(path.dirname(file), `.musync-${process.pid}-${Math.random().toString(36).slice(2)}.tmp`)
      try {
        const handle = await open(temporary, 'wx', before.mode & 0o777)
        try {
          await handle.writeFile(new Uint8Array(await updated.arrayBuffer()))
          await handle.sync()
        } finally {
          await handle.close()
        }
        const now = await stat(file)
        if (now.mtimeMs !== before.mtimeMs || now.size !== before.size) throw new FileError('A file was changed by something else at the same time, so it was left alone.')
        await rename(temporary, file)
      } finally {
        await unlink(temporary).catch(() => undefined)
      }
      const after = await stat(file)
      return { size: after.size, modifiedAt: Math.floor(after.mtimeMs), fingerprint: await fingerprintFile(file, after.size) }
    },

    async remove(relative: string) {
      try {
        await unlink(await roots.locate(relative))
      } catch (error) {
        if ((error as NodeJS.ErrnoException)?.code !== 'ENOENT') throw error
        // Already gone, unless the whole folder is missing because a drive is disconnected.
        await stat(path.dirname(roots.absolute(relative)))
      }
    },
  }
}

export type MusicFiles = ReturnType<typeof createMusicFiles>
