import type { ArtistImage, Track } from '../types'

export const readStored = <T,>(key: string, fallback: T): T => {
  try {
    const value = localStorage.getItem(key)
    return value ? JSON.parse(value) as T : fallback
  } catch {
    return fallback
  }
}

/** Save to browser storage. Returns false instead of throwing when storage is full or blocked. */
export function writeStored(key: string, value: unknown) {
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
    return true
  } catch (error) {
    console.warn(`Could not save ${key}`, error)
    return false
  }
}

const NAS_CACHE = 'musync-nas-tracks'
// File contents cannot be stored as JSON; they live in IndexedDB.
const withoutFile = (track: Track): Track => ({ ...track, file: undefined })
export const readNasCache = () => readStored<Track[]>(NAS_CACHE, []).map(withoutFile)
export const writeNasCache = (tracks: Track[]) => writeStored(NAS_CACHE, tracks.map(withoutFile))
export function updateNasCache(updated: Track[]) {
  const byId = new Map(updated.map(track => [track.id, track]))
  const cached = readNasCache()
  return cached.some(track => byId.has(track.id)) ? writeNasCache(cached.map(track => byId.get(track.id) || track)) : true
}

type StoredArtistImage = ArtistImage & { artist: string }

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('musync-library', 2)
    request.onupgradeneeded = () => {
      const stores = request.result.objectStoreNames
      if (!stores.contains('tracks')) request.result.createObjectStore('tracks', { keyPath: 'id' })
      if (!stores.contains('artistImages')) request.result.createObjectStore('artistImages', { keyPath: 'artist' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(name: 'tracks' | 'artistImages', mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDatabase()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(name, mode)
      const request = run(transaction.objectStore(name))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    db.close()
  }
}

export const saveLocalTrack = (track: Track) => withStore('tracks', 'readwrite', store => store.put(track))
export const loadLocalTracks = () => withStore<Track[]>('tracks', 'readonly', store => store.getAll())
export const deleteLocalTrack = (id: string) => withStore('tracks', 'readwrite', store => store.delete(id))

export const saveArtistImage = (artist: string, image: ArtistImage) => withStore('artistImages', 'readwrite', store => store.put({ ...image, artist }))
export const deleteArtistImage = (artist: string) => withStore('artistImages', 'readwrite', store => store.delete(artist))

/** Load artist photos, first moving any that earlier versions kept in localStorage. */
export async function loadArtistImages(): Promise<Record<string, ArtistImage>> {
  const legacyKey = 'musync-artist-images'
  const stored = await withStore<StoredArtistImage[]>('artistImages', 'readonly', store => store.getAll())
  const images = Object.fromEntries(stored.map(({ artist, ...image }) => [artist, image]))
  const legacy = readStored<Record<string, ArtistImage>>(legacyKey, {})
  for (const [artist, image] of Object.entries(legacy)) {
    if (images[artist]) continue
    await saveArtistImage(artist, image)
    images[artist] = image
  }
  localStorage.removeItem(legacyKey)
  return images
}
