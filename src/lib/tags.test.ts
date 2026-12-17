import { describe, expect, it } from 'vitest'
import { readMp3Tags, writeMp3Tags } from './tags'

const bytes = (text: string) => Uint8Array.from(text, char => char.charCodeAt(0))
const join = (...parts: Uint8Array[]) => Uint8Array.from(parts.flatMap(part => [...part]))
const synchsafe = (n: number) => new Uint8Array([(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127])
const plain = (n: number) => new Uint8Array([n >>> 24, n >> 16, n >> 8, n])
const audio = new Uint8Array([0xff, 0xfb, 0x90, 0x64, 1, 2, 3, 4, 5])

const frame = (version: number, id: string, body: Uint8Array, flags = 0) => version === 2
  ? join(bytes(id), plain(body.length).slice(1), body)
  : join(bytes(id), version === 4 ? synchsafe(body.length) : plain(body.length), new Uint8Array([0, flags]), body)
const text = (value: string) => bytes(`\0${value}`)
const mp3 = (version: number, frames: Uint8Array[], flags = 0) => {
  const payload = join(...frames, new Uint8Array(20))
  return new Blob([join(bytes('ID3'), new Uint8Array([version, 0, flags]), synchsafe(payload.length), payload, audio)])
}
const contents = async (blob: Blob) => String.fromCharCode(...new Uint8Array(await blob.arrayBuffer()))

const jpegA = 'data:image/jpeg;base64,/9j/AAEC'
const pngB = 'data:image/png;base64,iVBORw0='

const rich = (version: 3 | 4) => mp3(version, [
  frame(version, 'TIT2', text('Song')),
  frame(version, 'TPE1', text('Artist')),
  frame(version, 'TRCK', text('3/12')),
  frame(version, 'USLT', bytes('\0eng\0la la la')),
  frame(version, 'COMM', bytes('\0engiTunNORM\0 00001')),
  frame(version, 'COMM', bytes('\0eng\0my note')),
  frame(version, 'TXXX', bytes('\0REPLAYGAIN_TRACK_GAIN\0-7.1 dB')),
  frame(version, 'TXXX', bytes('\0MOOD\0Dreamy')),
  frame(version, 'PRIV', bytes('secret\0data')),
  frame(version, 'APIC', join(bytes('\0image/jpeg\0'), new Uint8Array([4, 0, 9, 9, 9]))),
  frame(version, 'APIC', join(bytes('\0image/jpeg\0'), new Uint8Array([3, 0, 0xff, 0xd8, 0xff, 0, 1, 2]))),
])

describe.each([3, 4] as const)('MP3 tags, ID3v2.%i', version => {
  it('reads the front cover and the real note', async () => {
    const tags = await readMp3Tags(rich(version))
    expect(tags).toMatchObject({ title: 'Song', trackNumber: '3', trackCount: '12', lyrics: 'la la la', notes: 'my note', mood: 'Dreamy', cover: jpegA })
  })

  it('changes only the cover when only the cover is given', async () => {
    const before = await readMp3Tags(rich(version))
    const output = await writeMp3Tags(rich(version), { cover: pngB })
    expect(await readMp3Tags(output)).toEqual({ ...before, cover: pngB })
    const raw = await contents(output)
    for (const kept of ['REPLAYGAIN_TRACK_GAIN', 'PRIV', 'iTunNORM', '\x04\0\x09\x09\x09']) expect(raw).toContain(kept)
    expect(raw.endsWith(String.fromCharCode(...audio))).toBe(true)
  })

  it('updates, clears and keeps non-Latin text, over repeated edits', async () => {
    let file = await writeMp3Tags(rich(version), { title: '夜に駆ける', mood: '', year: '2019-12-15', trackNumber: '4', lyrics: 'new\nwords' })
    file = await writeMp3Tags(file, { artist: 'YOASOBI' })
    const tags = await readMp3Tags(file)
    expect(tags).toMatchObject({ title: '夜に駆ける', artist: 'YOASOBI', year: '2019-12-15', trackNumber: '4', trackCount: '12', lyrics: 'new\nwords' })
    expect(tags.mood).toBeUndefined()
    expect((await contents(file)).split('USLT')).toHaveLength(2)
  })
})

describe('older and unusual files', () => {
  it('keeps ID3v2.2 tags and unknown frames', async () => {
    const file = mp3(2, [frame(2, 'TT2', text('Old')), frame(2, 'TP1', text('Band')), frame(2, 'XYZ', bytes('keep me'))])
    const output = await writeMp3Tags(file, { title: 'New', cover: pngB })
    expect(await readMp3Tags(output)).toMatchObject({ title: 'New', artist: 'Band', cover: pngB })
    expect(await contents(output)).toContain('keep me')
  })

  it('carries ID3v1 values into the new tag', async () => {
    const v1 = new Uint8Array(128)
    v1.set(bytes('TAG')); v1.set(bytes('Title'), 3); v1.set(bytes('Singer'), 33); v1.set(bytes('1999'), 93)
    const output = await writeMp3Tags(new Blob([audio, v1]), { title: 'Better title' })
    expect(await readMp3Tags(output)).toMatchObject({ title: 'Better title', artist: 'Singer', year: '1999' })
  })

  it('reads unsynchronised tags', async () => {
    const body = bytes('\0image/jpeg\0\x03\0').length
    const apic = join(bytes('APIC'), plain(body + 6), new Uint8Array([0, 0]), bytes('\0image/jpeg\0\x03\0'), new Uint8Array([0xff, 0xd8, 0xff, 0, 0, 1, 2]))
    expect((await readMp3Tags(mp3(3, [apic], 0x80))).cover).toBe(jpegA)
  })

  it('handles v2.4 tags with plain frame sizes', async () => {
    const long = 'x'.repeat(200)
    const file = mp3(4, [join(bytes('TIT2'), plain(201), new Uint8Array([0, 0]), text(long)), frame(4, 'TPE1', text('Artist'))])
    const output = await writeMp3Tags(file, { album: 'Album' })
    expect(await readMp3Tags(output)).toMatchObject({ title: long, artist: 'Artist', album: 'Album' })
  })

  it('refuses to rewrite a damaged tag', async () => {
    const broken = mp3(3, [frame(3, 'TIT2', text('Song')), join(bytes('TPE1'), plain(99999), new Uint8Array([0, 0]))])
    await expect(writeMp3Tags(broken, { title: 'x' })).rejects.toThrow('could not be read safely')
  })
})
