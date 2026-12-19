import { useRef, useState } from 'react'
import { Search, Upload, X } from 'lucide-react'
import { blobAsDataUrl } from '../lib/files'
import { searchArtistPhotos } from '../lib/metadata'
import type { ArtworkResult } from '../types'
import { PasteableArtwork } from './PasteableArtwork'

export function ArtistImageModal({ artist, currentImage, onClose, onSave }: { artist: string; currentImage: string; onClose: () => void; onSave: (url: string) => void }) {
  const [draft, setDraft] = useState(currentImage)
  const [query, setQuery] = useState(artist)
  const [results, setResults] = useState<ArtworkResult[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const searchImages = async () => {
    setSearching(true)
    setError('')
    try {
      const found = await searchArtistPhotos(query.trim() || artist, artist)
      setResults(found)
      if (!found.length) setError('No images found. Try another search.')
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Image search failed.')
    } finally {
      setSearching(false)
    }
  }

  const selectImage = async (result: ArtworkResult) => {
    let url = result.cover
    try {
      const response = await fetch(result.cover)
      if (response.ok) url = await blobAsDataUrl(await response.blob())
    } catch { /* The remote image can still be used directly if it cannot be embedded. */ }
    setDraft(url)
    setResults([])
  }

  const uploadImage = async (file?: File) => {
    if (!file || !file.type.startsWith('image/')) return
    try {
      setDraft(await blobAsDataUrl(file))
      setResults([])
      setError('')
    } catch { setError('Could not read that image. Try another file.') }
  }

  return <div className="modal-backdrop" onClick={() => onClose()}><div className="modal edit-track-modal edit-artist-modal" onClick={event => event.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">ARTIST DETAILS</span><h3>Edit artist image</h3></div><button className="icon-button" onClick={() => onClose()} aria-label="Close" title="Close"><X size={18}/></button></div><div className="artist-image-modal-layout"><div className="artist-image-preview"><PasteableArtwork src={draft} alt={`${artist} preview`} empty={<span>{artist.slice(0, 1).toUpperCase()}</span>} onImage={image => { setDraft(image); setResults([]); setError('') }}/></div><div className="artist-image-modal-actions"><strong>{artist}</strong><p>Search for an image or upload one from your device.</p><button className="secondary-button" onClick={() => inputRef.current?.click()}><Upload size={14}/> Upload image</button><input ref={inputRef} type="file" accept="image/*" hidden onChange={event => { void uploadImage(event.target.files?.[0]); event.target.value = '' }}/>{draft && <button className="artist-remove-image" onClick={() => setDraft('')}>Remove image</button>}</div></div><div className="art-search"><label className="field-label">Search artist images</label><div className="art-search-row"><input className="modal-input" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => event.key === 'Enter' && void searchImages()} placeholder="Search artist or image name"/><button className="secondary-button" disabled={searching} onClick={() => void searchImages()}><Search size={14}/>{searching ? 'Searching…' : 'Search'}</button></div><small className="art-credit">Image search by Wikimedia Commons.</small>{error && <p className="art-error">{error}</p>}<div className="art-results">{results.map(result => <button key={result.id} className="art-result" onClick={() => void selectImage(result)}><img src={result.cover} alt=""/><span><strong>{result.title}</strong><small>{result.artist}</small></span></button>)}</div></div><div className="modal-actions"><button className="secondary-button" onClick={() => onClose()}>Cancel</button><button className="primary-button compact" onClick={() => onSave(draft)}>Save image</button></div></div></div>
}
