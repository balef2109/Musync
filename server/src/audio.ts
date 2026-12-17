import { open } from 'node:fs/promises'
import path from 'node:path'
import { FLACDecoder } from '@wasm-audio-decoders/flac'
import { MPEGDecoder } from 'mpg123-decoder'

/** Formats whose sound Musync can measure. */
export const measurable = new Set(['.mp3', '.flac', '.wav'])
const SECONDS = 90
const CHUNK = 256 * 1024

export type Samples = { data: Float32Array; rate: number }

/** Mixes audio to one channel at about 11 kHz as it arrives, so a long song never sits in memory. */
function createCollector(limitSeconds: number) {
  let data = new Float32Array(0)
  let length = 0
  let factor = 0
  let rate = 0
  let sum = 0
  let held = 0
  return {
    get full() { return rate > 0 && length >= data.length },
    add(channels: ArrayLike<number>[], sampleRate: number) {
      if (!channels[0]?.length || !sampleRate) return
      if (!rate) {
        factor = Math.max(1, Math.round(sampleRate / 11025))
        rate = sampleRate / factor
        data = new Float32Array(Math.ceil(limitSeconds * rate))
      }
      for (let i = 0; i < channels[0].length && length < data.length; i += 1) {
        for (const channel of channels) sum += channel[i] / channels.length
        held += 1
        if (held === factor) { data[length] = sum / factor; length += 1; sum = 0; held = 0 }
      }
    },
    result: (skipSeconds = 0): Samples => ({ data: data.subarray(Math.min(Math.floor(skipSeconds * rate), Math.floor(length / 3)), length), rate }),
  }
}

type WavFormat = { float: boolean; channels: number; rate: number; bytes: number; start: number; size: number }
function readWavHeader(header: Buffer, fileSize: number): WavFormat {
  if (header.toString('latin1', 0, 4) !== 'RIFF' || header.toString('latin1', 8, 12) !== 'WAVE') throw new Error('Not a WAV file')
  let format: Omit<WavFormat, 'start' | 'size'> | null = null
  for (let at = 12; at + 8 <= header.length;) {
    const name = header.toString('latin1', at, at + 4)
    const size = header.readUInt32LE(at + 4)
    if (name === 'fmt ' && at + 24 <= header.length) {
      const code = header.readUInt16LE(at + 8)
      const kind = code === 0xfffe && at + 34 <= header.length ? header.readUInt16LE(at + 32) : code
      if (kind !== 1 && kind !== 3) throw new Error('Unsupported WAV encoding')
      format = { float: kind === 3, channels: header.readUInt16LE(at + 10), rate: header.readUInt32LE(at + 12), bytes: header.readUInt16LE(at + 22) / 8 }
    }
    if (name === 'data') {
      if (!format || !format.channels || ![2, 3, 4].includes(format.bytes) || (format.float && format.bytes !== 4)) throw new Error('Unsupported WAV encoding')
      return { ...format, start: at + 8, size: Math.min(size, fileSize - at - 8) }
    }
    at += 8 + size + size % 2
  }
  throw new Error('Unsupported WAV layout')
}

/** Read up to 90 seconds from the middle of a song. */
export async function readSamples(file: string, duration: number): Promise<Samples> {
  const handle = await open(file)
  try {
    const { size } = await handle.stat()
    const read = async (start: number, length: number) => {
      const buffer = Buffer.alloc(Math.min(length, Math.max(0, size - start)))
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, start)
      return buffer.subarray(0, bytesRead)
    }
    const middle = duration > SECONDS ? (duration - SECONDS) / 2 : 0
    const extension = path.extname(file).toLowerCase()

    if (extension === '.wav') {
      const { float, channels, rate, bytes, start, size: audioSize } = readWavHeader(await read(0, 1024 * 1024), size)
      const collector = createCollector(SECONDS)
      const frame = bytes * channels
      let at = start + Math.floor(middle * rate) * frame
      while (at < start + audioSize && !collector.full) {
        const chunk = await read(at, Math.min(Math.floor(CHUNK / frame) * frame, start + audioSize - at))
        const count = Math.floor(chunk.length / frame)
        if (!count) break
        collector.add(Array.from({ length: channels }, (_, channel) => Float32Array.from({ length: count }, (_, i) => {
          const offset = i * frame + channel * bytes
          return float ? chunk.readFloatLE(offset) : chunk.readIntLE(offset, bytes) / 2 ** (bytes * 8 - 1)
        })), rate)
        at += count * frame
      }
      return collector.result()
    }

    const isMp3 = extension === '.mp3'
    const decoder = isMp3 ? new MPEGDecoder({ enableGapless: false }) : new FLACDecoder()
    try {
      await decoder.ready
      // MP3 can be picked up anywhere. FLAC has to be read from the start, so its quiet opening is dropped instead.
      const collector = createCollector(isMp3 ? SECONDS : SECONDS + 20)
      // Tags at the front of an MP3 can hold a large picture, which must not be read as sound.
      const tag = isMp3 ? await read(0, 10) : Buffer.alloc(0)
      const audioStart = tag.toString('latin1', 0, 3) === 'ID3' ? 10 + ((tag[6] & 127) << 21 | (tag[7] & 127) << 14 | (tag[8] & 127) << 7 | tag[9] & 127) : 0
      let at = isMp3 && duration ? audioStart + Math.floor((size - audioStart) * middle / duration) : 0
      while (at < size && !collector.full) {
        const chunk = await read(at, CHUNK)
        if (!chunk.length) break
        const { channelData, sampleRate } = await decoder.decode(new Uint8Array(chunk))
        collector.add(channelData, sampleRate)
        at += chunk.length
      }
      return collector.result(isMp3 ? 0 : 20)
    } finally {
      await decoder.free()
    }
  } finally {
    await handle.close()
  }
}
