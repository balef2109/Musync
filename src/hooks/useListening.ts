import { startTransition, useCallback, useEffect, useMemo, useState } from 'react'
import { buildSeasonalMemoryPlaylists, type HomeCategory, type MonthlyMemorySelection, type SeasonalMemoryPlaylist } from '../lib/memories'
import { readStored, writeStored } from '../lib/storage'
import type { PersonalData, PlayHistoryEvent, Track } from '../types'

/** A random order that stays the same until the seed changes, even as songs come and go. */
function inRandomOrder(tracks: Track[], seed: number) {
  const place = (id: string) => { let hash = seed; for (let index = 0; index < id.length; index += 1) hash = Math.imul(hash ^ id.charCodeAt(index), 16777619); return (hash ^ (hash >>> 15)) >>> 0 }
  return tracks.map(track => ({ track, place: place(track.id) })).sort((a, b) => a.place - b.place).map(item => item.track)
}

/** Play history, and the Home lists built from it. */
export function useListening(tracks: Track[], libraryLoaded: boolean, serverUserId?: number) {
  // With a server, history comes from it; only the monthly pick is remembered in this browser.
  const keepHere = serverUserId === undefined
  const monthlyKey = keepHere ? 'musync-old-favorites-monthly-selection' : `musync-monthly-selection-${serverUserId}`
  const initial = <T,>(key: string, fallback: T): T => keepHere ? readStored(key, fallback) : fallback
  const [homeCategory, setHomeCategory] = useState<HomeCategory>('Random picks')
  const [randomSeed, setRandomSeed] = useState(() => Math.floor(Math.random() * 1e9))
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(() => initial('musync-play-counts', {}))
  const [skipCounts, setSkipCounts] = useState<Record<string, number>>(() => initial('musync-skip-counts', {}))
  const [recentPlayIds, setRecentPlayIds] = useState<string[]>(() => initial('musync-recent-plays', []))
  const [playHistory, setPlayHistory] = useState<PlayHistoryEvent[]>(() => initial('musync-play-history', []))
  const [seasonalMemoryPlaylists, setSeasonalMemoryPlaylists] = useState<SeasonalMemoryPlaylist[]>(() => initial('musync-seasonal-memory-playlists', []))
  const [monthlyMemorySelection, setMonthlyMemorySelection] = useState<MonthlyMemorySelection>(() => readStored(monthlyKey, { monthKey: '', seasonId: '' }))
  const [currentMonthKey, setCurrentMonthKey] = useState(() => { const now = new Date(); return `${now.getFullYear()}-${now.getMonth() + 1}` })

  const generatedSeasonalMemoryPlaylists = useMemo(() => buildSeasonalMemoryPlaylists(playHistory, tracks), [playHistory, tracks])
  const eligibleSeasonalMemoryPlaylists = useMemo(() => {
    const [year, month] = currentMonthKey.split('-').map(Number)
    const currentMonthIndex = year * 12 + month - 1
    return seasonalMemoryPlaylists.filter(playlist => currentMonthIndex - (playlist.endYear * 12 + playlist.endMonth - 1) >= 2)
  }, [seasonalMemoryPlaylists, currentMonthKey])

  useEffect(() => { if (keepHere) writeStored('musync-play-counts', playCounts) }, [keepHere, playCounts])
  useEffect(() => { if (keepHere) writeStored('musync-skip-counts', skipCounts) }, [keepHere, skipCounts])
  useEffect(() => { if (keepHere) writeStored('musync-recent-plays', recentPlayIds) }, [keepHere, recentPlayIds])
  useEffect(() => { if (keepHere) writeStored('musync-play-history', playHistory) }, [keepHere, playHistory])
  useEffect(() => { if (keepHere) writeStored('musync-seasonal-memory-playlists', seasonalMemoryPlaylists) }, [keepHere, seasonalMemoryPlaylists])
  useEffect(() => { writeStored(monthlyKey, monthlyMemorySelection) }, [monthlyKey, monthlyMemorySelection])

  useEffect(() => {
    if (!libraryLoaded) return // Songs still loading are not deleted songs.
    const [year, month] = currentMonthKey.split('-').map(Number)
    const currentMonthIndex = year * 12 + month - 1
    const knownTrackIds = new Set(tracks.map(track => track.id))
    startTransition(() => {
      setSeasonalMemoryPlaylists(previous => {
        const merged = new Map(previous.map(playlist => [playlist.id, playlist]))
        for (const generated of generatedSeasonalMemoryPlaylists) {
          const seasonIsOld = currentMonthIndex - (generated.endYear * 12 + generated.endMonth - 1) >= 2
          if (!seasonIsOld || !merged.has(generated.id)) merged.set(generated.id, generated)
        }
        return [...merged.values()].map(playlist => ({ ...playlist, trackIds: playlist.trackIds.filter(id => knownTrackIds.has(id)) })).filter(playlist => playlist.trackIds.length > 0)
      })
    })
  }, [generatedSeasonalMemoryPlaylists, currentMonthKey, tracks, libraryLoaded])

  useEffect(() => {
    const refreshMonth = () => { const now = new Date(); setCurrentMonthKey(`${now.getFullYear()}-${now.getMonth() + 1}`) }
    const timer = window.setInterval(refreshMonth, 60 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!libraryLoaded) return
    const selectionIsValid = monthlyMemorySelection.monthKey === currentMonthKey && monthlyMemorySelection.seasonId && eligibleSeasonalMemoryPlaylists.some(playlist => playlist.id === monthlyMemorySelection.seasonId)
    if (selectionIsValid) return
    if (monthlyMemorySelection.monthKey === currentMonthKey && !monthlyMemorySelection.seasonId && !eligibleSeasonalMemoryPlaylists.length) return
    const previousSeasonId = monthlyMemorySelection.monthKey === currentMonthKey ? monthlyMemorySelection.previousSeasonId : monthlyMemorySelection.seasonId || monthlyMemorySelection.previousSeasonId
    if (!eligibleSeasonalMemoryPlaylists.length) {
      startTransition(() => setMonthlyMemorySelection({ monthKey: currentMonthKey, seasonId: '', previousSeasonId }))
      return
    }
    const alternatives = eligibleSeasonalMemoryPlaylists.filter(playlist => playlist.id !== previousSeasonId)
    const choices = alternatives.length ? alternatives : eligibleSeasonalMemoryPlaylists
    const selected = choices[Math.floor(Math.random() * choices.length)]
    startTransition(() => setMonthlyMemorySelection({ monthKey: currentMonthKey, seasonId: selected.id, previousSeasonId }))
  }, [currentMonthKey, eligibleSeasonalMemoryPlaylists, monthlyMemorySelection, libraryLoaded])

  const byPlays = (counts: Record<string, number>) => tracks.filter(track => counts[track.id] > 0).sort((a, b) => counts[b.id] - counts[a.id] || a.title.localeCompare(b.title))
  const inLibrary = (ids: string[]) => { const byId = new Map(tracks.map(track => [track.id, track])); return ids.map(id => byId.get(id)).filter((track): track is Track => Boolean(track)) }
  const recentTracks = inLibrary(recentPlayIds)
  const mostPlayedTracks = byPlays(playCounts)
  const homeCategoryTracks = homeCategory === 'Most skipped' ? byPlays(skipCounts)
    : homeCategory === 'Old favorites' ? inLibrary(seasonalMemoryPlaylists.find(playlist => playlist.id === monthlyMemorySelection.seasonId)?.trackIds ?? [])
    : inRandomOrder(tracks, randomSeed)
  const activeMemorySeason = seasonalMemoryPlaylists.find(playlist => playlist.id === monthlyMemorySelection.seasonId)

  const selectHomeCategory = (category: HomeCategory) => {
    setHomeCategory(category)
    if (category === 'Random picks') setRandomSeed(Math.floor(Math.random() * 1e9))
  }

  const recordStarted = useCallback((trackId: string) => {
    setPlayCounts(current => ({ ...current, [trackId]: (current[trackId] || 0) + 1 }))
    setRecentPlayIds(current => [trackId, ...current.filter(id => id !== trackId)].slice(0, 50))
    setPlayHistory(current => [...current, { trackId, playedAt: Date.now() }].slice(-10000))
  }, [])
  const recordSkipped = useCallback((trackId: string) => {
    setSkipCounts(current => ({ ...current, [trackId]: (current[trackId] || 0) + 1 }))
  }, [])

  const replaceTrackIds = (replacedIds: ReadonlyMap<string, string>) => {
    const swap = (id: string) => replacedIds.get(id) ?? id
    const merge = (counts: Record<string, number>) => {
      const merged: Record<string, number> = {}
      for (const [id, count] of Object.entries(counts)) merged[swap(id)] = (merged[swap(id)] || 0) + count
      return merged
    }
    setPlayCounts(merge)
    setSkipCounts(merge)
    setRecentPlayIds(ids => [...new Set(ids.map(swap))])
    setPlayHistory(events => events.map(event => ({ ...event, trackId: swap(event.trackId) })))
    setSeasonalMemoryPlaylists(seasons => seasons.map(season => ({ ...season, trackIds: [...new Set(season.trackIds.map(swap))] })))
  }

  const loadHistory = useCallback((personal: PersonalData) => {
    setPlayCounts(personal.playCounts)
    setSkipCounts(personal.skipCounts)
    setRecentPlayIds(personal.recentPlayIds)
    setPlayHistory(personal.playHistory)
  }, [])

  return { loadHistory, playCounts, playHistory, recentTracks, mostPlayedTracks, homeCategory, selectHomeCategory, homeCategoryTracks, activeMemorySeason, recordStarted, recordSkipped, replaceTrackIds }
}
