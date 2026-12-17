import { createHash } from 'node:crypto'
import { access, mkdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** Recognise a picture by its contents; only formats that cannot carry scripts are accepted. */
function pictureType(data: Uint8Array) {
  const text = Buffer.from(data.subarray(0, 12)).toString('latin1')
  if (text.startsWith('\xff\xd8\xff')) return 'jpg'
  if (text.startsWith('\x89PNG')) return 'png'
  if (text.startsWith('GIF8')) return 'gif'
  if (text.startsWith('RIFF') && text.slice(8) === 'WEBP') return 'webp'
  return null
}

export function createCoverStore(dataDir: string) {
  const directory = path.join(dataDir, 'covers')
  return {
    directory,
    /** Save a picture once, named by its contents. Returns null if it is not a supported picture. */
    async save(data: Uint8Array): Promise<string | null> {
      const type = pictureType(data)
      if (!type) return null
      const name = `${createHash('sha256').update(data).digest('hex').slice(0, 40)}.${type}`
      const target = path.join(directory, name)
      if (await access(target).then(() => true, () => false)) return name
      await mkdir(directory, { recursive: true })
      const temporary = `${target}.${process.pid}-${Math.random().toString(36).slice(2)}.tmp`
      await writeFile(temporary, data)
      await rename(temporary, target)
      return name
    },
  }
}

export type CoverStore = ReturnType<typeof createCoverStore>
