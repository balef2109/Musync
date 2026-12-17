import type { Track } from '../types'

export function getTrackFileName(track: Track) {
  if (track.fileName?.trim()) return track.fileName
  if (!track.audioUrl) return ''
  try {
    const url = new URL(track.audioUrl, window.location.href)
    if (url.protocol === 'blob:' || url.protocol === 'data:') return ''
    return decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1) || '')
  } catch {
    return ''
  }
}

export function getTrackAudioType(track: Track) {
  const extension = getTrackFileName(track).match(/\.([^.]+)$/)?.[1]
  if (extension) return extension.toUpperCase()
  const mimeType = track.file?.type.toLowerCase()
  if (!mimeType) return ''
  const formats: Record<string, string> = {
    'audio/aac': 'AAC',
    'audio/aiff': 'AIFF',
    'audio/flac': 'FLAC',
    'audio/mpeg': 'MP3',
    'audio/mp4': 'M4A',
    'audio/ogg': 'OGG',
    'audio/opus': 'OPUS',
    'audio/wav': 'WAV',
    'audio/wave': 'WAV',
    'audio/x-aiff': 'AIFF',
    'audio/x-flac': 'FLAC',
    'audio/x-wav': 'WAV',
  }
  return formats[mimeType] || (mimeType.startsWith('audio/') ? mimeType.slice(6).toUpperCase() : '')
}

export const blobAsDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(blob)
})

export const estimateMp3Duration = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.slice(0, Math.min(blob.size, 256 * 1024)).arrayBuffer())
  let offset = 0
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) offset = 10 + ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9])
  const mpeg1Layer3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
  const mpeg2Layer3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
  for (let i = offset; i + 4 < bytes.length; i++) {
    const header = (bytes[i] * 0x1000000) + (bytes[i + 1] << 16) + (bytes[i + 2] << 8) + bytes[i + 3]
    if ((header & 0xffe00000) !== 0xffe00000) continue
    const version = (header >>> 19) & 3
    const layer = (header >>> 17) & 3
    const bitrateIndex = (header >>> 12) & 15
    const sampleIndex = (header >>> 10) & 3
    if (version === 1 || layer !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || sampleIndex === 3) continue
    const kbps = (version === 3 ? mpeg1Layer3 : mpeg2Layer3)[bitrateIndex]
    return (blob.size * 8) / (kbps * 1000)
  }
  return 0
}

export const getAudioDuration = (blob: Blob) => new Promise<number>(resolve => {
  const audio = new Audio()
  const url = URL.createObjectURL(blob)
  let done = false
  const finish = (duration: number) => {
    if (done) return
    done = true
    URL.revokeObjectURL(url)
    if (Number.isFinite(duration) && duration > 0) resolve(duration)
    else void estimateMp3Duration(blob).then(resolve).catch(() => resolve(0))
  }
  audio.onloadedmetadata = () => finish(audio.duration)
  audio.onerror = () => finish(0)
  audio.src = url
})

export const isMp3 = (track: Track) => Boolean(track.file && track.fileName?.toLowerCase().endsWith('.mp3'))
