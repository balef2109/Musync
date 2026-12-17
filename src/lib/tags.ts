export type AudioTags = { title?: string; artist?: string; albumArtist?: string; album?: string; year?: string; genre?: string; trackNumber?: string; trackCount?: string; discNumber?: string; discCount?: string; composer?: string; notes?: string; publisher?: string; copyright?: string; language?: string; isrc?: string; mood?: string; bpm?: string; musicalKey?: string; rating?: string; lyrics?: string; cover?: string }

const synchsafe = (bytes: Uint8Array, at: number) => (bytes[at] << 21) | (bytes[at + 1] << 14) | (bytes[at + 2] << 7) | bytes[at + 3]
const be32 = (bytes: Uint8Array, at: number) => (bytes[at] * 0x1000000) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3]

function decodeText(data: Uint8Array) {
  if (!data.length) return ''
  const encoding = data[0]
  const body = data.slice(1)
  try {
    const label = encoding === 1 ? 'utf-16' : encoding === 2 ? 'utf-16be' : encoding === 3 ? 'utf-8' : 'windows-1252'
    return new TextDecoder(label).decode(body).replace(/\0+$/g, '').trim()
  } catch {
    return new TextDecoder().decode(body).replace(/\0+$/g, '').trim()
  }
}

function decodeComment(data: Uint8Array) {
  if (data.length < 5) return ''
  const encoding = data[0]
  let offset = 4 // text encoding, language, then description
  if (encoding === 1 || encoding === 2) {
    while (offset + 1 < data.length && (data[offset] !== 0 || data[offset + 1] !== 0)) offset += 2
    offset += 2
  } else {
    const end = data.indexOf(0, offset)
    offset = end < 0 ? data.length : end + 1
  }
  return decodeText(new Uint8Array([encoding, ...data.subarray(offset)]))
}

function decodePicture(data: Uint8Array, version: number) {
  if (!data.length) return undefined
  const encoding = data[0]
  let offset = 1
  let mime = 'image/jpeg'
  if (version === 2) {
    mime = `image/${String.fromCharCode(...data.slice(offset, offset + 3)).toLowerCase()}`
    offset += 3
  } else {
    const end = data.indexOf(0, offset)
    if (end < 0) return undefined
    mime = new TextDecoder().decode(data.slice(offset, end)) || mime
    offset = end + 1
  }
  offset += 1 // picture type
  if (encoding === 1 || encoding === 2) {
    while (offset + 1 < data.length && (data[offset] !== 0 || data[offset + 1] !== 0)) offset += 2
    offset += 2
  } else {
    const end = data.indexOf(0, offset)
    offset = end < 0 ? data.length : end + 1
  }
  const image = data.slice(offset)
  if (!image.length) return undefined
  let binary = ''
  for (let i = 0; i < image.length; i += 0x8000) binary += String.fromCharCode(...image.subarray(i, i + 0x8000))
  return `data:${mime};base64,${btoa(binary)}`
}

type Frame = { id: string; raw: Uint8Array; body: Uint8Array | null }
type ParsedTag = { version: number; frames: Frame[]; audioStart: number; complete: boolean }

const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes)
const isFrameId = (id: string) => /^[A-Z][A-Z0-9 ]{2,3}$/.test(id)

/** Undo ID3 "unsynchronisation", which stores every 0xFF as 0xFF 0x00 when needed. */
function removeUnsync(data: Uint8Array) {
  const output = new Uint8Array(data.length)
  let length = 0
  for (let i = 0; i < data.length; i += 1) {
    output[length++] = data[i]
    if (data[i] === 0xff && data[i + 1] === 0) i += 1
  }
  return output.slice(0, length)
}

/** The readable content of a frame, or null when it is compressed or encrypted. */
function frameBody(body: Uint8Array, version: number, flags: number): Uint8Array | null {
  if (version === 3) {
    if (flags & 0xc0) return null
    return flags & 0x20 ? body.subarray(1) : body
  }
  if (version === 4) {
    if (flags & 0x0c) return null
    let content = body
    if (flags & 0x40) content = content.subarray(1)
    if (flags & 0x01) content = content.subarray(4)
    return flags & 0x02 ? removeUnsync(content) : content
  }
  return body
}

async function parseTag(file: Blob): Promise<ParsedTag | null> {
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer())
  if (header.length < 10 || ascii(header.subarray(0, 3)) !== 'ID3') return null
  const version = header[3]
  const tagSize = synchsafe(header, 6)
  const audioStart = 10 + tagSize + (version === 4 && header[5] & 0x10 ? 10 : 0)
  if (version < 2 || version > 4) return { version, frames: [], audioStart, complete: false }

  let bytes = new Uint8Array(await file.slice(10, 10 + tagSize).arrayBuffer())
  if (bytes.length < tagSize) return { version, frames: [], audioStart, complete: false }
  if (version < 4 && header[5] & 0x80) bytes = removeUnsync(bytes)

  let cursor = 0
  if (version > 2 && header[5] & 0x40) cursor = version === 4 ? synchsafe(bytes, 0) : be32(bytes, 0) + 4

  const idLength = version === 2 ? 3 : 4
  const headerLength = version === 2 ? 6 : 10
  const startsFrameOrEnds = (at: number) => at === bytes.length || (at < bytes.length && (bytes[at] === 0 || isFrameId(ascii(bytes.subarray(at, at + idLength)))))
  const frames: Frame[] = []
  let complete = true
  while (cursor + headerLength <= bytes.length && bytes[cursor] !== 0) {
    const id = ascii(bytes.subarray(cursor, cursor + idLength))
    let size = version === 2 ? (bytes[cursor + 3] << 16) | (bytes[cursor + 4] << 8) | bytes[cursor + 5]
      : version === 4 ? synchsafe(bytes, cursor + 4) : be32(bytes, cursor + 4)
    const start = cursor + headerLength
    // Some older taggers wrote plain sizes into v2.4 tags.
    const plainSize = version === 4 ? be32(bytes, cursor + 4) : size
    const misSized = plainSize !== size && !startsFrameOrEnds(start + size) && startsFrameOrEnds(start + plainSize)
    if (misSized) size = plainSize
    if (!isFrameId(id) || start + size > bytes.length) { complete = false; break }
    const raw = bytes.slice(cursor, start + size)
    if (misSized) raw.set(encodeSynchsafe(size), 4)
    frames.push({ id, raw, body: frameBody(raw.subarray(headerLength), version, version === 2 ? 0 : raw[9]) })
    cursor = start + size
  }
  return { version, frames, audioStart, complete }
}

const textFields: Record<string, keyof AudioTags> = { TIT2: 'title', TT2: 'title', TPE1: 'artist', TP1: 'artist', TPE2: 'albumArtist', TP2: 'albumArtist', TALB: 'album', TAL: 'album', TDRC: 'year', TYER: 'year', TYE: 'year', TCON: 'genre', TCO: 'genre', TRCK: 'trackNumber', TRK: 'trackNumber', TPOS: 'discNumber', TPA: 'discNumber', TCOM: 'composer', TCM: 'composer', TPUB: 'publisher', TPB: 'publisher', TCOP: 'copyright', TCR: 'copyright', TLAN: 'language', TLA: 'language', TSRC: 'isrc', TRC: 'isrc', TBPM: 'bpm', TBP: 'bpm', TKEY: 'musicalKey', TKE: 'musicalKey' }
const isDateFrame = (id: string) => id === 'TDAT' || id === 'TDA'

/** Split "description, zero, value" as used by custom text and comment frames. */
function splitDescription(encoding: number, data: Uint8Array) {
  const wide = encoding === 1 || encoding === 2
  let end = -1
  if (wide) {
    for (let i = 0; i + 1 < data.length; i += 2) if (data[i] === 0 && data[i + 1] === 0) { end = i; break }
  } else end = data.indexOf(0)
  const decode = (part: Uint8Array) => decodeText(new Uint8Array([encoding, ...part]))
  if (end < 0) return { description: '', value: '' }
  return { description: decode(data.subarray(0, end)), value: decode(data.subarray(end + (wide ? 2 : 1))) }
}

const customText = (frame: Frame) => (frame.id === 'TXXX' || frame.id === 'TXX') && frame.body && frame.body.length > 1
  ? splitDescription(frame.body[0], frame.body.subarray(1)) : null

/** Find the one comment, lyrics and picture frame that Musync shows, so an edit replaces only that one. */
function findShownFrames(frames: Frame[]) {
  const comments = frames.filter(frame => (frame.id === 'COMM' || frame.id === 'COM') && frame.body && frame.body.length > 4)
  const describe = (frame: Frame) => splitDescription(frame.body![0], frame.body!.subarray(4)).description
  const pictures = frames.filter(frame => (frame.id === 'APIC' || frame.id === 'PIC') && frame.body)
  const pictureType = (frame: Frame) => frame.id === 'PIC' ? frame.body![4] : frame.body![frame.body!.indexOf(0, 1) + 1]
  return {
    notes: comments.find(frame => !describe(frame)) ?? comments.find(frame => !/^itun/i.test(describe(frame))),
    lyrics: frames.find(frame => (frame.id === 'USLT' || frame.id === 'ULT') && frame.body),
    cover: pictures.find(frame => pictureType(frame) === 3) ?? pictures[0],
  }
}

async function readVersion1Tags(file: Blob): Promise<AudioTags> {
  const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 128)).arrayBuffer())
  if (tail.length < 128 || ascii(tail.subarray(0, 3)) !== 'TAG') return {}
  const field = (start: number, length: number) => new TextDecoder('windows-1252').decode(tail.slice(start, start + length)).replace(/\0/g, '').trim()
  return { title: field(3, 30), artist: field(33, 30), album: field(63, 30), year: field(93, 4), genre: '' }
}

export async function readMp3Tags(file: Blob): Promise<AudioTags> {
  const parsed = await parseTag(file)
  if (!parsed) return readVersion1Tags(file)
  const tags: AudioTags = {}
  let dayMonth = ''
  for (const frame of parsed.frames) {
    if (!frame.body) continue
    const key = textFields[frame.id]
    if (key && !tags[key]) tags[key] = decodeText(frame.body)
    if (isDateFrame(frame.id)) dayMonth = decodeText(frame.body)
    const custom = customText(frame)
    if (custom?.description.toLowerCase() === 'mood') tags.mood = custom.value
    if (custom?.description.toLowerCase() === 'rating') tags.rating = custom.value
  }
  // Before v2.4 the day and month were stored apart from the year, as DDMM.
  if (/^\d{4}$/.test(tags.year || '') && /^\d{4}$/.test(dayMonth)) tags.year = `${tags.year}-${dayMonth.slice(2)}-${dayMonth.slice(0, 2)}`
  const shown = findShownFrames(parsed.frames)
  if (shown.notes) tags.notes = decodeComment(shown.notes.body!)
  if (shown.lyrics) tags.lyrics = decodeComment(shown.lyrics.body!)
  if (shown.cover) tags.cover = decodePicture(shown.cover.body!, shown.cover.id === 'PIC' ? 2 : 3)
  for (const key of ['trackNumber', 'discNumber'] as const) {
    const value = tags[key]
    if (!value) continue
    const [position, total] = value.split('/', 2)
    tags[key] = position.trim()
    if (total?.trim()) tags[key === 'trackNumber' ? 'trackCount' : 'discCount'] = total.trim()
  }
  return tags
}

const encodeSynchsafe = (size: number) => new Uint8Array([(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f])
const concatBytes = (...parts: Uint8Array[]) => {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let offset = 0
  for (const part of parts) { output.set(part, offset); offset += part.length }
  return output
}
const latin = (value: string) => Uint8Array.from(value, char => char.charCodeAt(0))

function encodeText(value: string, version: number) {
  if (version === 4) return new TextEncoder().encode(value)
  // UTF-8 is only valid from v2.4, so older tags get UTF-16 with a byte-order mark.
  const output = new Uint8Array(2 + value.length * 2)
  output.set([0xff, 0xfe])
  for (let i = 0; i < value.length; i += 1) output.set([value.charCodeAt(i) & 0xff, value.charCodeAt(i) >> 8], 2 + i * 2)
  return output
}

function buildFrame(id: string, body: Uint8Array, version: number) {
  const size = body.length
  if (version === 2) return concatBytes(latin(id), new Uint8Array([size >> 16, size >> 8, size]), body)
  const sizeBytes = version === 4 ? encodeSynchsafe(size) : new Uint8Array([size >>> 24, size >> 16, size >> 8, size])
  return concatBytes(latin(id), sizeBytes, new Uint8Array([0, 0]), body)
}

/**
 * Write only the given tags into an MP3 and keep everything else in the file.
 * A missing (undefined) tag is left alone; an empty string removes it.
 * Throws when the existing tag cannot be read safely, so nothing is lost by rewriting it.
 */
export async function writeMp3Tags(file: Blob, changes: AudioTags) {
  const parsed = await parseTag(file)
  if (parsed && !parsed.complete) throw new Error('The existing tags in this file could not be read safely.')
  const version = parsed?.version ?? 4
  const frames = parsed?.frames ?? []
  const existing = await readMp3Tags(file)
  // A new v2 tag hides an old v1 tag, so carry the v1 values over.
  const tags: AudioTags = parsed ? { ...changes } : { ...existing, ...Object.fromEntries(Object.entries(changes).filter(([, value]) => value !== undefined)) }
  const changed = (key: keyof AudioTags) => tags[key] !== undefined
  const value = (key: keyof AudioTags) => (tags[key] ?? existing[key] ?? '').trim()

  const encoding = version === 4 ? 3 : 1
  const terminator = version === 4 ? new Uint8Array([0]) : new Uint8Array([0, 0])
  const text = (content: string) => encodeText(content, version)
  const removed = new Set<Frame>()
  const added: Uint8Array[] = []
  const add = (id: string, ...body: Uint8Array[]) => added.push(buildFrame(id, concatBytes(...body), version))
  const addText = (id: string, content: string) => { if (content) add(id, new Uint8Array([encoding]), text(content)) }
  const removeField = (key: keyof AudioTags) => frames.forEach(frame => { if (textFields[frame.id] === key) removed.add(frame) })

  const simpleFields = [['title', 'TT2', 'TIT2'], ['artist', 'TP1', 'TPE1'], ['albumArtist', 'TP2', 'TPE2'], ['album', 'TAL', 'TALB'], ['genre', 'TCO', 'TCON'], ['composer', 'TCM', 'TCOM'], ['publisher', 'TPB', 'TPUB'], ['copyright', 'TCR', 'TCOP'], ['language', 'TLA', 'TLAN'], ['isrc', 'TRC', 'TSRC'], ['bpm', 'TBP', 'TBPM'], ['musicalKey', 'TKE', 'TKEY']] as const
  for (const [key, oldId, id] of simpleFields) {
    if (!changed(key)) continue
    removeField(key)
    addText(version === 2 ? oldId : id, value(key))
  }
  for (const [numberKey, countKey, oldId, id] of [['trackNumber', 'trackCount', 'TRK', 'TRCK'], ['discNumber', 'discCount', 'TPA', 'TPOS']] as const) {
    if (!changed(numberKey) && !changed(countKey)) continue
    removeField(numberKey)
    const [number, embeddedTotal] = value(numberKey).split('/', 2)
    const total = (tags[countKey] ?? embeddedTotal ?? existing[countKey] ?? '').trim()
    if (number) addText(version === 2 ? oldId : id, total ? `${number}/${total}` : number)
  }
  if (changed('year')) {
    removeField('year')
    frames.forEach(frame => { if (isDateFrame(frame.id)) removed.add(frame) })
    const date = value('year')
    if (version === 4) addText('TDRC', date)
    else {
      addText(version === 2 ? 'TYE' : 'TYER', date.slice(0, 4))
      const day = date.match(/^\d{4}-(\d{2})-(\d{2})/)
      if (day) addText(version === 2 ? 'TDA' : 'TDAT', day[2] + day[1])
    }
  }
  for (const [key, description] of [['mood', 'MOOD'], ['rating', 'RATING']] as const) {
    if (!changed(key)) continue
    frames.forEach(frame => { if (customText(frame)?.description.toUpperCase() === description) removed.add(frame) })
    if (value(key)) add(version === 2 ? 'TXX' : 'TXXX', new Uint8Array([encoding]), text(description), terminator, text(value(key)))
  }
  const shown = findShownFrames(frames)
  for (const [key, oldId, id] of [['notes', 'COM', 'COMM'], ['lyrics', 'ULT', 'USLT']] as const) {
    if (!changed(key)) continue
    const current = shown[key]
    if (current) removed.add(current)
    const language = current?.body ? current.body.slice(1, 4) : latin('eng')
    if (value(key)) add(version === 2 ? oldId : id, new Uint8Array([encoding]), language, text(''), terminator, text(value(key)))
  }
  if (tags.cover?.startsWith('data:image/')) {
    const cover = new Uint8Array(await (await fetch(tags.cover)).arrayBuffer())
    const mime = tags.cover.slice(5, tags.cover.indexOf(';'))
    if (shown.cover) removed.add(shown.cover)
    if (version === 2) add('PIC', new Uint8Array([0]), latin(mime === 'image/png' ? 'PNG' : 'JPG'), new Uint8Array([3, 0]), cover)
    else add('APIC', new Uint8Array([0]), latin(mime), new Uint8Array([0, 3, 0]), cover)
  }

  const payload = concatBytes(...added, ...frames.filter(frame => !removed.has(frame)).map(frame => frame.raw))
  if (payload.length >= 0x10000000) throw new Error('These tags are too large to store in an MP3.')
  const header = concatBytes(latin('ID3'), new Uint8Array([version, 0, 0]), encodeSynchsafe(payload.length))
  return new Blob([header, payload, file.slice(parsed?.audioStart ?? 0)], { type: file.type || 'audio/mpeg' })
}
