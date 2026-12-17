import { useEffect, useRef, useState } from 'react'
import { findWikipediaPhoto } from '../lib/metadata'
import { deleteArtistImage, loadArtistImages, saveArtistImage } from '../lib/storage'
import type { ArtistImage } from '../types'

/** Artist photos: saved ones first, then a Wikipedia lookup for visible artists without one. */
export function useArtistImages(visibleArtists: string[], onError: (message: string) => void) {
  const [artistImages, setArtistImages] = useState<Record<string, ArtistImage>>({})
  const [loaded, setLoaded] = useState(false)
  const lookedUpRef = useRef(new Set<string>())

  useEffect(() => {
    loadArtistImages()
      .then(images => setArtistImages(current => ({ ...images, ...current })))
      .catch(() => onError('Artist photos saved in this browser could not be loaded.'))
      .finally(() => setLoaded(true))
  }, [onError])

  useEffect(() => {
    if (!loaded) return
    const missing = visibleArtists.filter(artist => !artistImages[artist] && !lookedUpRef.current.has(artist))
    for (const artist of missing) lookedUpRef.current.add(artist)
    const lookUp = (artist: string) => findWikipediaPhoto(artist).then(photo => {
        if (!photo) return
        setArtistImages(current => current[artist] ? current : { ...current, [artist]: photo })
        return saveArtistImage(artist, photo)
      }).catch(() => lookedUpRef.current.delete(artist))
    const work = async () => { for (let artist = missing.shift(); artist !== undefined; artist = missing.shift()) await lookUp(artist) }
    for (let i = 0; i < 4; i += 1) void work()
  }, [loaded, visibleArtists, artistImages])

  const setArtistImage = (artist: string, image: ArtistImage | null) => {
    lookedUpRef.current.add(artist)
    setArtistImages(current => {
      const next = { ...current }
      if (image) next[artist] = image
      else delete next[artist]
      return next
    })
    const saving: Promise<unknown> = image ? saveArtistImage(artist, image) : deleteArtistImage(artist)
    saving.catch(() => onError('The artist photo could not be saved. This browser may be out of storage space.'))
  }

  return { artistImages, setArtistImage }
}
