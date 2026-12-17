import { useState } from 'react'
import { searchAlbumArtwork } from '../lib/metadata'
import { blobAsDataUrl } from '../lib/files'
import type { ArtworkResult } from '../types'

export function useArtworkSearch(initialQuery: string, fallbackQuery = initialQuery) {
  const [artQuery, setArtQuery] = useState(initialQuery)
  const [artResults, setArtResults] = useState<ArtworkResult[]>([])
  const [selectedArtResultId, setSelectedArtResultId] = useState('')
  const [artSearchSubmitted, setArtSearchSubmitted] = useState(false)
  const [artSearching, setArtSearching] = useState(false)
  const [artError, setArtError] = useState('')

  const searchArtwork = async () => {
    const query = artQuery.trim() || fallbackQuery.trim()
    if (!query) return
    setArtSearchSubmitted(true)
    setArtSearching(true)
    setArtError('')
    setArtResults([])
    setSelectedArtResultId('')
    try {
      const results = await searchAlbumArtwork(query)
      setArtResults(results)
      if (!results.length) setArtError('No artwork results found. Try a different artist or album search.')
    } catch (error) {
      setArtError(error instanceof Error ? error.message : 'Artwork search failed.')
    } finally {
      setArtSearching(false)
    }
  }

  /** Download the chosen cover so it can be embedded; fall back to linking to it. */
  const chooseArtwork = async (url: string, resultId = '') => {
    setSelectedArtResultId(resultId)
    setArtError('')
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error('Could not download the cover image.')
      return await blobAsDataUrl(await response.blob())
    } catch {
      setArtError('Preview selected. If it cannot be embedded, upload a cover image from your device.')
      return url
    }
  }

  /** Mark a result without using its picture yet. */
  const selectArtwork = (resultId: string) => { setSelectedArtResultId(resultId); setArtError('') }
  return { artQuery, setArtQuery, artResults, selectedArtResultId, artSearchSubmitted, artSearching, artError, searchArtwork, selectArtwork, chooseArtwork }
}
