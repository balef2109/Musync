import { closeSync, fstatSync, ftruncateSync, fsyncSync, openSync, readSync, writeSync } from 'node:fs'
import type { MusicFolder } from '../../src/types.ts'

const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode })

// The one line that connects a NAS folder to /music, such as:  - "/volume1/music:/music:ro"
const musicLine = /^([ \t]*-[ \t]+)(["']?)(\/[^\r\n]*?):\/music((?::[a-zA-Z,]+)?)\2([ \t]*(?:#[^\r\n]*)?)(?=\r?$)/gm

/** The folder as Docker needs it. File Station shows USB drives as /usbshare1, but their real path is /volumeUSB1/usbshare. */
export function toDockerPath(input: string) {
  const folder = input.trim().replace(/^(["'])(.*)\1$/, '$2').replace(/^\/usbshare(\d+)(?=\/|$)/, '/volumeUSB$1/usbshare').replace(/\/{2,}/g, '/').replace(/\/$/, '')
  if (!folder.startsWith('/')) throw fail('Enter the full path, starting with /. For example, /volume1/music.')
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f-\x9f\u2028\u2029:"\\]/.test(folder)) throw fail('The path cannot contain a colon, double quote, backslash or line break.')
  if (folder.split('/').some(part => part === '..' || part === '.')) throw fail('Enter the full path without . or .. in it.')
  if (folder.split('/').length < 3) throw fail('Choose a folder inside a volume, such as /volume1/music.')
  return folder
}

export function readMusicFolder(yaml: string) {
  const found = [...yaml.matchAll(musicLine)]
  return found.length === 1 ? found[0][3].replaceAll('$$', '$') : null
}

/** Replace only the folder. Everything else, including whether Musync may change files, stays as written. */
export function setMusicFolder(yaml: string, folder: string) {
  if (readMusicFolder(yaml) === null) throw fail('Musync could not find the music folder line in compose.yaml, so nothing was changed.', 409)
  return yaml.replace(musicLine, (_line, start: string, _quote, _folder, mode: string, end: string) => `${start}"${folder.replaceAll('$', '$$$$')}:/music${mode}"${end}`)
}

/** Open the file for editing, or return null when this copy of Musync has not been given one. */
export function openCompose(file: string | undefined) {
  if (!file) return null
  try {
    const handle = openSync(file, 'r+')
    if (fstatSync(handle).isFile()) return handle
    closeSync(handle)
  } catch { /* Musync runs without it; the owner can still copy the line by hand. */ }
  return null
}

export function createCompose(handle: number | null) {
  const read = () => {
    if (handle === null) return ''
    const data = Buffer.alloc(fstatSync(handle).size)
    return data.toString('utf8', 0, readSync(handle, data, 0, data.length, 0))
  }
  const lineIn = (yaml: string) => yaml.match(musicLine)?.[0].trim() ?? null
  /** The folder this run of Musync started with. A new one is used only after the project is built again. */
  const inUse = readMusicFolder(read())

  const current = (): MusicFolder => {
    const yaml = read()
    const folder = readMusicFolder(yaml)
    return { folder, line: folder === null ? null : lineIn(yaml), saved: false, waiting: folder !== inUse, editable: folder !== null }
  }
  const change = (input: string): MusicFolder => {
    const folder = toDockerPath(input)
    // Without the file, work out the line so the owner can paste it in.
    if (handle === null) return { folder, line: lineIn(setMusicFolder('- /volume1/music:/music:ro', folder)), saved: false, waiting: false, editable: false }
    const yaml = setMusicFolder(read(), folder)
    const data = Buffer.from(yaml)
    // The file is shared with the NAS, so it is written in place; replacing it would break that link.
    for (let written = 0; written < data.length;) written += writeSync(handle, data, written, data.length - written, written)
    ftruncateSync(handle, data.length)
    fsyncSync(handle)
    return { ...current(), saved: true }
  }
  return { current, change, close: () => { if (handle !== null) closeSync(handle) } }
}
