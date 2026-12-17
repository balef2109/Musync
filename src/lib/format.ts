import type { MetaColumn } from '../types'

export const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds)) return '0:00'
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0')
  return `${mins}:${secs}`
}

export const metaColumnLabels: Record<MetaColumn, string> = { rating: 'Rating', year: 'Release year', genre: 'Genre', trackNumber: 'Track number', discNumber: 'Disc number', composer: 'Composer' }
