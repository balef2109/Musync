import type { Samples } from './audio.ts'

/** Energy runs from 0 (quiet and sparse) to 1 (loud and busy). */
export type Measurements = { bpm: number | null; key: string | null; energy: number | null }

/** The size of each frequency in a block of samples. */
function createSpectrum(size: number) {
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size))
  const cosines = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos(2 * Math.PI * i / size))
  const sines = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin(2 * Math.PI * i / size))
  const bits = Math.log2(size)
  const order = Uint32Array.from({ length: size }, (_, i) => { let reversed = 0; for (let b = 0; b < bits; b += 1) reversed |= ((i >> b) & 1) << (bits - 1 - b); return reversed })
  const real = new Float64Array(size)
  const imaginary = new Float64Array(size)
  const magnitudes = new Float64Array(size / 2)
  return (data: Float32Array, start: number) => {
    for (let i = 0; i < size; i += 1) { real[i] = data[start + order[i]] * window[order[i]]; imaginary[i] = 0 }
    for (let half = 1; half < size; half *= 2) {
      const step = size / (half * 2)
      for (let block = 0; block < size; block += half * 2) {
        for (let i = 0; i < half; i += 1) {
          const a = block + i
          const b = a + half
          const c = cosines[i * step]
          const s = sines[i * step]
          const re = real[b] * c + imaginary[b] * s
          const im = imaginary[b] * c - real[b] * s
          real[b] = real[a] - re; imaginary[b] = imaginary[a] - im
          real[a] += re; imaginary[a] += im
        }
      }
    }
    for (let i = 0; i < size / 2; i += 1) magnitudes[i] = Math.hypot(real[i], imaginary[i])
    return magnitudes
  }
}

const HOP = 128
const BLOCK = 1024
const BANDS = 32

/** How strongly the sound changes from moment to moment, which peaks on drum hits and new notes. */
function findOnsets({ data, rate }: Samples) {
  const spectrum = createSpectrum(BLOCK)
  const edges = Array.from({ length: BANDS + 1 }, (_, i) => Math.max(1, Math.round(40 * (Math.min(5000, rate / 2) / 40) ** (i / BANDS) * BLOCK / rate)))
  const frames = Math.max(0, Math.floor((data.length - BLOCK) / HOP) + 1)
  const onsets = new Float64Array(frames)
  let previous = new Float64Array(BANDS)
  let brightness = 0
  let total = 0
  for (let frame = 0; frame < frames; frame += 1) {
    const magnitudes = spectrum(data, frame * HOP)
    const bands = new Float64Array(BANDS)
    for (let band = 0; band < BANDS; band += 1) {
      let sum = 0
      const end = Math.max(edges[band] + 1, edges[band + 1])
      for (let bin = edges[band]; bin < end; bin += 1) sum += magnitudes[bin]
      bands[band] = Math.log1p(sum * 5 / (end - edges[band]))
      if (frame) onsets[frame] += Math.max(0, bands[band] - previous[band]) / BANDS
    }
    previous = bands
    for (let bin = 1; bin < magnitudes.length; bin += 1) { brightness += magnitudes[bin] * bin; total += magnitudes[bin] }
  }
  return { onsets, perSecond: rate / HOP, centroid: total ? brightness / total * rate / BLOCK : 0 }
}

function findTempo(onsets: Float64Array, perSecond: number) {
  // Remove slow changes in loudness so only the beat is left.
  const radius = Math.round(perSecond / 2)
  const beat = new Float64Array(onsets.length)
  let sum = 0
  for (let i = -radius; i < onsets.length; i += 1) {
    sum += (onsets[i + radius] ?? 0) - (onsets[i - radius - 1] ?? 0)
    if (i >= 0) beat[i] = Math.max(0, onsets[i] - sum / (radius * 2 + 1))
  }
  const longest = Math.ceil(perSecond * 60 / 50 * 4) + 2
  if (beat.length < longest * 2) return null
  const similarity = new Float64Array(longest + 1)
  for (let lag = 0; lag <= longest; lag += 1) {
    let product = 0
    for (let i = lag; i < beat.length; i += 1) product += beat[i] * beat[i - lag]
    similarity[lag] = product / (beat.length - lag)
  }
  const mean = beat.reduce((a, b) => a + b, 0) / beat.length
  const spread = similarity[0] - mean * mean
  if (!(spread > 0)) return null
  const at = (lag: number) => { const low = Math.floor(lag); return ((similarity[low] * (1 - lag + low) + (similarity[low + 1] ?? 0) * (lag - low)) - mean * mean) / spread }
  let best = { bpm: 0, score: -Infinity, strength: 0 }
  for (let bpm = 55; bpm <= 200; bpm += 0.25) {
    const lag = perSecond * 60 / bpm
    const strength = (at(lag) + at(lag * 2) + at(lag * 3) * 0.5 + at(lag * 4)) / 3.5
    // People hear speeds near 120 most readily; this settles half and double speed.
    const score = strength * Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.8) ** 2)
    if (score > best.score) best = { bpm, score, strength }
  }
  return best.strength > 0.03 ? Math.round(best.bpm) : null
}

const noteNames = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const majorProfile = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const minorProfile = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

function correlate(a: ArrayLike<number>, b: number[], shift: number) {
  const meanA = Array.from(a).reduce((x, y) => x + y, 0) / 12
  const meanB = b.reduce((x, y) => x + y, 0) / 12
  let top = 0
  let squareA = 0
  let squareB = 0
  for (let i = 0; i < 12; i += 1) {
    const x = a[(i + shift) % 12] - meanA
    const y = b[i] - meanB
    top += x * y; squareA += x * x; squareB += y * y
  }
  return top / (Math.sqrt(squareA * squareB) || 1)
}

/** Compare how often each note sounds with what is typical for every key. */
function findKey({ data, rate }: Samples) {
  const size = 8192
  const spectrum = createSpectrum(size)
  const notes = new Float64Array(12)
  const lowest = 110 * 2 ** (-0.5 / 12)
  for (let start = 0; start + size <= data.length; start += size / 2) {
    const magnitudes = spectrum(data, start)
    const block = new Float64Array(12)
    // Exactly four octaves, so every note gets the same chance.
    const first = Math.ceil(lowest * size / rate)
    const last = Math.floor(lowest * 16 * size / rate)
    let peak = 0
    for (let bin = first; bin <= last; bin += 1) peak = Math.max(peak, magnitudes[bin])
    for (let bin = first; bin <= last; bin += 1) {
      // Only clear peaks, so drums and noise count for little.
      if (magnitudes[bin] < peak * 0.05 || magnitudes[bin] < magnitudes[bin - 1] || magnitudes[bin] < magnitudes[bin + 1]) continue
      const pitch = 69 + 12 * Math.log2(bin * rate / size / 440)
      block[((Math.round(pitch) % 12) + 12) % 12] += Math.sqrt(magnitudes[bin]) * (1 - Math.abs(pitch - Math.round(pitch)))
    }
    const loudest = Math.max(...block)
    if (loudest > 0) block.forEach((value, note) => { notes[note] += value / loudest })
  }
  let best = { key: '', fit: 0 }
  for (let note = 0; note < 12; note += 1) {
    const major = correlate(notes, majorProfile, note)
    const minor = correlate(notes, minorProfile, note)
    if (major > best.fit) best = { key: noteNames[note], fit: major }
    if (minor > best.fit) best = { key: `${noteNames[note]}m`, fit: minor }
  }
  return best.fit >= 0.5 ? best.key : null
}

const scale = (value: number, low: number, high: number) => Math.min(1, Math.max(0, (value - low) / (high - low)))

export function describe({ data }: Samples, onsets: Float64Array, centroid: number) {
  let square = 0
  for (const value of data) square += value * value
  const loudness = 20 * Math.log10(Math.sqrt(square / data.length) || 1e-9)
  const activity = onsets.reduce((a, b) => a + b, 0) / onsets.length
  return { loudness, activity, centroid }
}

export function measure(samples: Samples): Measurements & { details?: ReturnType<typeof describe> } {
  const nothing = { bpm: null, key: null, energy: null }
  if (samples.data.length < samples.rate * 10) return nothing
  const { onsets, perSecond, centroid } = findOnsets(samples)
  const details = describe(samples, onsets, centroid)
  if (details.loudness < -55) return nothing
  const energy = scale(details.loudness, -24, -9) * 0.45 + scale(details.activity, 0.04, 0.11) * 0.3 + scale(details.centroid, 800, 1900) * 0.25
  return { bpm: findTempo(onsets, perSecond), key: findKey(samples), energy: Math.round(energy * 100) / 100, details }
}
