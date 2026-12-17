import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { createCompose, openCompose, readMusicFolder, setMusicFolder, toDockerPath } from './compose.ts'

const yaml = readFileSync(path.join(import.meta.dirname, '../../compose.yaml'), 'utf8')

describe('the music folder in compose.yaml', () => {
  it('turns a File Station path into one Docker can use', () => {
    expect(toDockerPath(' /volume1/music/ ')).toBe('/volume1/music')
    expect(toDockerPath('/usbshare1/Music/Google Play Music/Tracks')).toBe('/volumeUSB1/usbshare/Music/Google Play Music/Tracks')
    expect(toDockerPath('"/volume2/Música/Ann\'s $ongs"')).toBe("/volume2/Música/Ann's $ongs")
  })
  it('refuses paths that could change anything else', () => {
    for (const bad of ['music', '', '/', '/etc', '/volume1/../etc', '/volume1/a:/b', '/volume1/a"b', '/volume1/a\n  privileged: true', '/volume1/a\u2028b', '/volume1/a\\n']) expect(() => toDockerPath(bad), bad).toThrow()
  })
  it('changes only the folder', () => {
    expect(readMusicFolder(yaml)).toBe('/volume1/music')
    const changed = setMusicFolder(yaml, '/volume2/My $ongs')
    expect(readMusicFolder(changed)).toBe('/volume2/My $ongs')
    const different = changed.split('\n').filter((line, index) => line !== yaml.split('\n')[index])
    expect(different).toEqual(['      - "/volume2/My $$ongs:/music:ro"'])
    expect(setMusicFolder('  - /a/b:/music # mine\r\n', '/c/d')).toBe('  - "/c/d:/music" # mine\r\n')
  })
  it('leaves a file it does not understand alone', () => {
    expect(() => setMusicFolder('services: {}', '/volume1/a')).toThrow(/nothing was changed/)
    expect(() => setMusicFolder('- /a/b:/music\n- /c/d:/music\n', '/volume1/a')).toThrow(/nothing was changed/)
  })
  it('saves in place, shorter or longer, and reports that a rebuild is needed', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'musync-'))
    const file = path.join(folder, 'compose.yaml')
    writeFileSync(file, yaml)
    const compose = createCompose(openCompose(file))
    expect(compose.current()).toMatchObject({ folder: '/volume1/music', waiting: false, editable: true })
    expect(compose.change('/volume1/a much longer folder name/with ünicode')).toMatchObject({ saved: true, waiting: true })
    expect(compose.change('/v/a')).toMatchObject({ folder: '/v/a', saved: true })
    expect(readFileSync(file, 'utf8')).toBe(setMusicFolder(yaml, '/v/a'))
    expect(compose.change('/volume1/music').waiting).toBe(false)
    compose.close()
    rmSync(folder, { recursive: true })
  })
  it('gives the line to copy when there is no file', () => {
    expect(openCompose('/nowhere/compose.yaml')).toBeNull()
    expect(createCompose(null).change('/usbshare1/Music')).toMatchObject({ saved: false, editable: false, line: '- "/volumeUSB1/usbshare/Music:/music:ro"' })
  })
})
