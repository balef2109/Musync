import type { Track } from '../types'

export type MoodKey = 'calm' | 'focus' | 'uplifting' | 'energetic' | 'nostalgic'
type Mood = { id: MoodKey; name: string; description: string; genres: string[]; moods: string[] }
export const moodOptions: Mood[] = [
  { id: 'calm', name: 'Calm', description: 'Easygoing, softer sounds', genres: ['ambient', 'chill', 'chillout', 'acoustic', 'folk', 'classical', 'piano', 'new age', 'downtempo', 'soundtrack', 'soft rock', 'singer-songwriter', 'bossa nova', 'lullaby', 'meditation'], moods: ['calm', 'relax', 'relaxed', 'relaxing', 'peaceful', 'mellow', 'gentle', 'soothing', 'soft', 'dreamy', 'chill', 'quiet'] },
  { id: 'focus', name: 'Focus', description: 'Steady music for concentration', genres: ['instrumental', 'ambient', 'classical', 'jazz', 'minimal', 'minimalism', 'downtempo', 'soundtrack', 'score', 'lo-fi', 'lofi', 'lo-fi hip hop', 'post-rock', 'modern classical', 'idm'], moods: ['focus', 'focused', 'study', 'concentration', 'hypnotic', 'atmospheric', 'instrumental'] },
  { id: 'uplifting', name: 'Uplifting', description: 'Bright, positive songs', genres: ['pop', 'dance', 'disco', 'funk', 'soul', 'gospel', 'motown', 'reggae', 'ska', 'afrobeat', 'indie pop', 'k-pop', 'latin'], moods: ['uplifting', 'upbeat', 'happy', 'joyful', 'cheerful', 'positive', 'bright', 'hopeful', 'fun', 'feel good', 'feel-good', 'summer'] },
  { id: 'energetic', name: 'High energy', description: 'Driving rhythms and big sounds', genres: ['dance', 'electronic', 'edm', 'house', 'techno', 'trance', 'dubstep', 'rock', 'metal', 'metalcore', 'punk', 'hardcore', 'drum and bass', 'synthwave', 'hip hop', 'hip-hop', 'rap'], moods: ['energetic', 'high energy', 'intense', 'aggressive', 'powerful', 'driving', 'party', 'workout', 'exciting', 'angry'] },
  { id: 'nostalgic', name: 'Nostalgic', description: 'Older songs and older-era sounds', genres: ['retro', 'oldies', 'classic rock', 'classic pop', 'golden oldies', 'doo-wop', 'new wave', '60s', '70s', '80s', '90s'], moods: ['nostalgic', 'sentimental', 'wistful', 'retro', 'bittersweet'] },
]

const FITS = 1.5
const NOSTALGIC_UNTIL = 2010

/** Finds whole words, so "classic" is not found in "classical". */
const includesWord = (text: string, words: string[]) => {
  const padded = ` ${text.toLocaleLowerCase().replace(/[,;/|()]+/g, ' ').replace(/\s+/g, ' ')} `
  return words.some(word => padded.includes(` ${word} `) || padded.includes(` ${word.replaceAll(' ', '-')} `))
}

/** How far a value is between two points, from 0 to 1. The points may be given in either order. */
const between = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)))

/** Measured speeds can be half or double what people feel, which how busy the song sounds helps settle. */
export function feltTempo(track: Track) {
  const bpm = Number.parseFloat(track.bpm ?? '')
  if (!(bpm > 0)) return null
  if (track.energy !== undefined && track.energy >= 0.6 && bpm < 80) return bpm * 2
  if (track.energy !== undefined && track.energy < 0.5 && bpm > 140) return bpm / 2
  return bpm
}

const isMinor = (key?: string) => key?.trim() ? /^[a-g][#b♯♭]?\s*(m|min|minor|moll)$/i.test(key.trim()) && !/^[a-g][#b♯♭]?\s*M$/.test(key.trim()) || /^\d{1,2}A$/i.test(key.trim()) : null

/** How well a song's sound suits a mood. Negative when it clearly does not. */
function soundScore(track: Track, mood: MoodKey) {
  const { energy } = track
  const tempo = feltTempo(track)
  const minor = isMinor(track.musicalKey)
  let score = 0
  if (mood === 'calm') {
    if (energy !== undefined) score += between(energy, 0.52, 0.35) * 2 - between(energy, 0.52, 0.68) * 3
    if (tempo) score += tempo <= 95 ? 0.5 : tempo >= 130 ? -0.5 : 0
  }
  if (mood === 'focus') {
    if (energy !== undefined) score += energy >= 0.25 && energy <= 0.6 ? 0.75 : -between(energy, 0.6, 0.75) * 2
  }
  if (mood === 'uplifting') {
    if (minor !== null) score += minor ? -0.5 : 0.6
    if (tempo) score += tempo >= 92 && tempo <= 140 ? 0.6 : tempo < 75 ? -0.5 : 0
    if (energy !== undefined) score += energy >= 0.5 && energy <= 0.8 ? 0.5 : -between(energy, 0.42, 0.25)
  }
  if (mood === 'energetic') {
    if (energy !== undefined) score += between(energy, 0.6, 0.72) * 2 - between(energy, 0.6, 0.44) * 3
    if (tempo) score += tempo >= 118 ? 0.5 : tempo < 85 ? -0.5 : 0
  }
  return score
}

export function moodScore(track: Track, mood: MoodKey, favorites: ReadonlySet<string>) {
  const option = moodOptions.find(item => item.id === mood)!
  let score = soundScore(track, mood)
  if (track.genre && includesWord(track.genre, option.genres)) score += 1.5
  // A mood someone chose for the song says more than anything worked out from it.
  if (track.mood && includesWord(track.mood, option.moods)) score += 6
  else if (track.mood && moodOptions.some(other => other.id !== mood && includesWord(track.mood!, other.moods))) score -= 3
  const year = Number(track.year?.match(/\d{4}/)?.[0])
  if (mood === 'nostalgic' && year > 0) score += year <= NOSTALGIC_UNTIL ? 1.5 + between(year, NOSTALGIC_UNTIL, 1980) : 0
  const matched = score >= FITS
  return { score: score + (favorites.has(track.id) ? 0.25 : 0), matched }
}

export function shuffleItems<T>(items: readonly T[]) {
  const shuffled = [...items]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    const current = shuffled[index]
    shuffled[index] = shuffled[swapIndex]
    shuffled[swapIndex] = current
  }
  return shuffled
}

export const createMoodPlaylistId = () => `mood-${Date.now()}`

/** Only songs that suit the mood, best first. With `vary`, picks from the best matches so a new mix differs from the last. */
export function buildMoodMix(tracks: Track[], mood: MoodKey, favorites: string[], limit = 12, vary = false) {
  const favoriteIds = new Set(favorites)
  const matched = tracks.map(track => ({ track, ...moodScore(track, mood, favoriteIds) })).filter(item => item.matched)
    .sort((a, b) => b.score - a.score || a.track.title.localeCompare(b.track.title))
  const picked = vary ? shuffleItems(matched.slice(0, limit * 2)).slice(0, limit) : matched.slice(0, limit)
  return { tracks: picked.map(item => item.track), matchCount: matched.length }
}
