import type { PlayHistoryEvent, Track } from '../types'

export type HomeCategory = 'Random picks' | 'Old favorites' | 'Most skipped'
export const homeCategories: HomeCategory[] = ['Random picks', 'Old favorites', 'Most skipped']
export type SeasonalMemoryPlaylist = { id: string; name: string; trackIds: string[]; endYear: number; endMonth: number }
export type MonthlyMemorySelection = { monthKey: string; seasonId: string; previousSeasonId?: string }

export function getSeasonForDate(date: Date) {
  const month = date.getMonth()
  const year = date.getFullYear()
  if (month === 11) return { id: `winter-${year}`, name: `Winter ${year}`, endYear: year + 1, endMonth: 2 }
  if (month <= 1) return { id: `winter-${year - 1}`, name: `Winter ${year - 1}`, endYear: year, endMonth: 2 }
  if (month <= 4) return { id: `spring-${year}`, name: `Spring ${year}`, endYear: year, endMonth: 5 }
  if (month <= 7) return { id: `summer-${year}`, name: `Summer ${year}`, endYear: year, endMonth: 8 }
  return { id: `fall-${year}`, name: `Fall ${year}`, endYear: year, endMonth: 11 }
}

export function buildSeasonalMemoryPlaylists(history: PlayHistoryEvent[], tracks: Track[]): SeasonalMemoryPlaylist[] {
  const groups = new Map<string, SeasonalMemoryPlaylist & { counts: Map<string, number> }>()
  const titles = new Map(tracks.map(track => [track.id, track.title]))
  for (const event of history) {
    if (!titles.has(event.trackId)) continue
    const season = getSeasonForDate(new Date(event.playedAt))
    const group = groups.get(season.id) || { ...season, trackIds: [], counts: new Map<string, number>() }
    group.counts.set(event.trackId, (group.counts.get(event.trackId) || 0) + 1)
    groups.set(season.id, group)
  }
  return [...groups.values()].map(group => ({
    id: group.id,
    name: group.name,
    endYear: group.endYear,
    endMonth: group.endMonth,
    trackIds: [...group.counts.entries()].sort((a, b) => b[1] - a[1] || (titles.get(a[0]) || '').localeCompare(titles.get(b[0]) || '')).slice(0, 20).map(([trackId]) => trackId),
  }))
}
