import { useRef, useState } from 'react'
import { Download, Search, Upload, X } from 'lucide-react'
import { useArtworkSearch } from '../hooks/useArtworkSearch'
import { createDraft, type SongDraft } from '../lib/draft'
import { hasTimes, hideTimes, restoreTimes } from '../lib/lyrics'
import { blobAsDataUrl, getTrackAudioType, getTrackFileName } from '../lib/files'
import { findAlbumMetadata, findMetadataMatch, type MetadataMatch } from '../lib/metadata'
import type { Track } from '../types'
import { PasteableArtwork } from './PasteableArtwork'
import { LyricsSearch } from './LyricsSearch'

const TABS = ['Basics', 'Details', 'Lyrics'] as const
type EditorTab = typeof TABS[number]

type SongEditorProps = { track: Track; onClose: () => void; onSave: (draft: SongDraft) => void; onDownload: (track: Track) => void }

export function SongEditor({ track, onClose, onSave, onDownload }: SongEditorProps) {
  const [editDraft, setEditDraft] = useState(() => createDraft(track))
  const [songEditTab, setSongEditTab] = useState<EditorTab>('Basics')
  const [timedLyrics, setTimedLyrics] = useState(track.lyrics || '')
  const [lyricWords, setLyricWords] = useState(() => hideTimes(track.lyrics || ''))
  const [metadataEditStatus, setMetadataEditStatus] = useState('')
  const [metadataEditSearching, setMetadataEditSearching] = useState(false)
  const [foundMetadata, setFoundMetadata] = useState<MetadataMatch>({})
  const [artLoading, setArtLoading] = useState(false)
  const [withoutCover, setWithoutCover] = useState<string[]>([])
  const [acceptedMetadataFields, setAcceptedMetadataFields] = useState<(keyof MetadataMatch)[]>([])
  const coverInputRef = useRef<HTMLInputElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const lookupRef = useRef(0)
  const { artQuery, setArtQuery, artResults, selectedArtResultId, artSearchSubmitted, artSearching, artError, searchArtwork: searchForArtwork, selectArtwork, chooseArtwork } = useArtworkSearch([track.artist, track.album].filter(Boolean).join(' '), `${editDraft.artist} ${editDraft.album}`)
  const searchArtwork = () => { forgetMetadata(); return searchForArtwork() }
  const selectedAlbum = artResults.find(result => result.id === selectedArtResultId)
  const setCover = (cover: string) => setEditDraft(current => ({ ...current, cover }))
  const revertTrackArtwork = () => setCover(track.cover)

  const changeTab = (tab: EditorTab) => {
    setSongEditTab(tab)
    modalRef.current?.scrollTo({ top: 0 })
  }

  // The words are shown without their times, which go back in when the words change.
  const applyLyrics = (lyrics: string) => {
    setTimedLyrics(lyrics)
    setLyricWords(hideTimes(lyrics))
    setEditDraft(current => ({ ...current, lyrics }))
  }
  const editLyrics = (words: string) => {
    if (hasTimes(words)) { applyLyrics(words); return }
    setLyricWords(words)
    setEditDraft(current => ({ ...current, lyrics: restoreTimes(timedLyrics, words) }))
  }

  const forgetMetadata = () => {
    lookupRef.current++
    setFoundMetadata({})
    setMetadataEditStatus('')
    setMetadataEditSearching(false)
  }
  const selectAlbum = (id: string) => {
    // Details found on another album would be misleading next to this one.
    forgetMetadata()
    selectArtwork(id === selectedArtResultId ? '' : id)
  }

  const seeMetadata = async () => {
    const lookup = ++lookupRef.current
    setMetadataEditSearching(true)
    setFoundMetadata({})
    setMetadataEditStatus(selectedAlbum ? `Reading ${selectedAlbum.title}…` : 'Looking up a matching recording…')
    let found: MetadataMatch | null = null
    let status: string
    try {
      if (selectedAlbum) {
        const result = await findAlbumMetadata(selectedAlbum.id, { title: editDraft.title, duration: track.duration })
        found = result.metadata
        status = result.hasSong ? `From ${selectedAlbum.title} by ${selectedAlbum.artist}.` : `This song is not on ${selectedAlbum.title}. Only the album’s details are shown.`
      } else {
        found = await findMetadataMatch({ ...track, ...editDraft })
        status = found ? 'The closest match for this title and artist.' : 'No confident match found. Check the title and artist, or pick an album above.'
      }
    } catch (error) {
      status = error instanceof Error && !(error instanceof TypeError) ? error.message : 'MusicBrainz could not be reached. Try again in a moment.'
    }
    if (lookup !== lookupRef.current) return
    setFoundMetadata(Object.fromEntries(Object.entries(found ?? {}).flatMap(([key, value]) => value?.trim() ? [[key, value.trim()]] : [])))
    setMetadataEditStatus(status)
    setMetadataEditSearching(false)
  }

  const applyAlbumArt = async () => {
    if (!selectedAlbum) return
    setArtLoading(true)
    setCover(await chooseArtwork(selectedAlbum.cover, selectedAlbum.id))
    setArtLoading(false)
  }
  const applyMetadata = () => {
    setEditDraft(current => ({ ...current, ...foundMetadata }))
    setAcceptedMetadataFields(foundKeys)
    setMetadataEditStatus('Added to the current tags. Save changes to keep them.')
  }

  const foundKeys = Object.keys(foundMetadata) as (keyof MetadataMatch)[]
  const renderFoundMetadataField = (key: keyof MetadataMatch, label: string) => {
    const value = foundMetadata[key]
    return <div className={`metadata-found-row ${key === 'composer' ? 'metadata-found-wide' : ''}`} key={key}><strong>{label}</strong><span className={value ? 'metadata-found-value' : 'metadata-found-empty'} title={value}>{value || '—'}</span></div>
  }

  const automaticNames = { genre: 'Genre', bpm: 'BPM', musicalKey: 'Musical key' }
  const automatic = (track.automatic ?? []).map(name => automaticNames[name])

  return (
    <div className="modal-backdrop" onClick={() => onClose()}>
      <div className="modal edit-track-modal" ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="edit-song-title" onClick={event => event.stopPropagation()}>
        <div className="modal-top">
        <div className="modal-heading"><div><span className="section-kicker">LIBRARY DETAILS</span><h3 id="edit-song-title">Edit song</h3></div><button className="icon-button" onClick={() => onClose()} aria-label="Close" title="Close"><X size={18}/></button></div>
        <div className="song-edit-tabs" role="tablist" aria-label="Song details tabs">{TABS.map(tab => <button key={tab} type="button" role="tab" aria-selected={songEditTab === tab} className={songEditTab === tab ? 'active' : ''} onClick={() => changeTab(tab)}>{tab}</button>)}</div>
        </div>
        <div className="track-editor-columns">
          <section className="current-track-panel">
            <div className="editor-pane-title">{songEditTab === 'Basics' ? 'CURRENT ALBUM ART & TAGS' : `CURRENT ${songEditTab.toUpperCase()}`}</div>
            {songEditTab === 'Basics' && <><div className="current-art-row"><PasteableArtwork className="current-art-preview" src={editDraft.cover} alt="Current album artwork" onImage={setCover}/><div className="current-art-actions"><button className="secondary-button" onClick={() => coverInputRef.current?.click()}><Upload size={14}/> Upload artwork</button><input ref={coverInputRef} type="file" accept="image/*" hidden onChange={async event => { const file = event.target.files?.[0]; if (file) { setCover(await blobAsDataUrl(file)) } event.target.value = '' }}/><button className="text-button artwork-revert-link" onClick={revertTrackArtwork} disabled={editDraft.cover === track.cover}>Revert artwork</button></div></div><div className="current-meta-title">CURRENT TAGS</div></>}
            <div className="current-meta-grid">
              {songEditTab === 'Basics' && <>
              <label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('title')}>Song title<input className="modal-input" value={editDraft.title} onChange={event => setEditDraft(current => ({ ...current, title: event.target.value }))}/></label>
              <label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('artist')}>Artist<input className="modal-input" value={editDraft.artist} onChange={event => setEditDraft(current => ({ ...current, artist: event.target.value }))}/></label>
              <label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('album')}>Album<input className="modal-input" value={editDraft.album} onChange={event => setEditDraft(current => ({ ...current, album: event.target.value }))}/></label>
              <label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('albumArtist')}>Album artist<input className="modal-input" value={editDraft.albumArtist} onChange={event => setEditDraft(current => ({ ...current, albumArtist: event.target.value }))}/></label>
              <label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('year')}>Release date<input className="modal-input" value={editDraft.year} onChange={event => setEditDraft(current => ({ ...current, year: event.target.value }))} placeholder="YYYY-MM-DD"/></label>
              <label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('genre')}>Genre<input className="modal-input" value={editDraft.genre} onChange={event => setEditDraft(current => ({ ...current, genre: event.target.value }))}/></label>
              <div className="metadata-input-pair"><label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('trackNumber')}>Track #<input className="modal-input" value={editDraft.trackNumber} onChange={event => setEditDraft(current => ({ ...current, trackNumber: event.target.value }))}/></label><label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('trackCount')}>Tracks<input className="modal-input" value={editDraft.trackCount} onChange={event => setEditDraft(current => ({ ...current, trackCount: event.target.value }))}/></label></div>
              <div className="metadata-input-pair"><label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('discNumber')}>Disc #<input className="modal-input" value={editDraft.discNumber} onChange={event => setEditDraft(current => ({ ...current, discNumber: event.target.value }))}/></label><label className="metadata-input-field" data-updated={acceptedMetadataFields.includes('discCount')}>Discs<input className="modal-input" value={editDraft.discCount} onChange={event => setEditDraft(current => ({ ...current, discCount: event.target.value }))}/></label></div>
              <label className="metadata-input-field metadata-input-wide" data-updated={acceptedMetadataFields.includes('composer')}>Composer<input className="modal-input" value={editDraft.composer} onChange={event => setEditDraft(current => ({ ...current, composer: event.target.value }))}/></label>
              <label className="metadata-input-field metadata-input-wide">Notes<textarea className="modal-input metadata-notes-input" value={editDraft.notes} onChange={event => setEditDraft(current => ({ ...current, notes: event.target.value }))} rows={3}/></label>
              </>}
              {songEditTab === 'Details' && <>
                <div className="metadata-input-field metadata-input-wide"><span>File Location</span><output className="metadata-info-value">{track.audioUrl || (track.file || track.source === 'local' ? 'Local file (path unavailable)' : 'Unavailable')}</output></div>
                <div className="metadata-input-field"><span>File Name</span><output className="metadata-info-value">{getTrackFileName(track) || 'Unavailable'}</output></div>
                <div className="metadata-input-field"><span>Audio Type</span><output className="metadata-info-value">{getTrackAudioType(track) || 'Unavailable'}</output></div>
                {automatic.length > 0 && <p className="metadata-input-wide automatic-note">{automatic.join(', ').replace(/, ([^,]*)$/, ' and $1')} {automatic.length === 1 ? 'was' : 'were'} filled in automatically. Type over {automatic.length === 1 ? 'it' : 'them'} to use your own.</p>}
                <label className="metadata-input-field">BPM<input className="modal-input" inputMode="decimal" value={editDraft.bpm} onChange={event => setEditDraft(current => ({ ...current, bpm: event.target.value }))}/></label>
                <label className="metadata-input-field">Mood<input className="modal-input" value={editDraft.mood} onChange={event => setEditDraft(current => ({ ...current, mood: event.target.value }))} placeholder="e.g. Dreamy"/></label>
                <label className="metadata-input-field">Musical Key<input className="modal-input" value={editDraft.musicalKey} onChange={event => setEditDraft(current => ({ ...current, musicalKey: event.target.value }))} placeholder="e.g. C minor"/></label>
                <label className="metadata-input-field">Publisher<input className="modal-input" value={editDraft.publisher} onChange={event => setEditDraft(current => ({ ...current, publisher: event.target.value }))}/></label>
                <label className="metadata-input-field">Copyright<input className="modal-input" value={editDraft.copyright} onChange={event => setEditDraft(current => ({ ...current, copyright: event.target.value }))}/></label>
                <label className="metadata-input-field">Language<input className="modal-input" value={editDraft.language} onChange={event => setEditDraft(current => ({ ...current, language: event.target.value }))} placeholder="e.g. English"/></label>
                <label className="metadata-input-field">ISRC<input className="modal-input" value={editDraft.isrc} onChange={event => setEditDraft(current => ({ ...current, isrc: event.target.value }))}/></label>
                <label className="metadata-input-field">Rating<input className="modal-input" type="number" min="0" max="5" value={editDraft.rating} onChange={event => setEditDraft(current => ({ ...current, rating: event.target.value }))} placeholder="0–5 stars"/></label>
              </>}
              {songEditTab === 'Lyrics' && <>
                <label className="metadata-input-field metadata-input-wide">Lyrics<textarea className="modal-input metadata-notes-input lyrics-editor" value={lyricWords} onChange={event => editLyrics(event.target.value)} rows={14} placeholder="Add or edit song lyrics"/></label>
              </>}
            </div>
          </section>
          <section className="suggested-track-panel">
            <div className="editor-pane-title">{songEditTab === 'Basics' ? 'SUGGESTED ART & TAGS' : songEditTab === 'Lyrics' ? 'FOUND LYRICS' : `SUGGESTED ${songEditTab.toUpperCase()}`}</div>
            {songEditTab === 'Details' && <p className="tab-context-note">These fields are saved with your library and written to supported MP3 tags.</p>}
            {songEditTab === 'Lyrics' && <LyricsSearch song={{ title: editDraft.title, artist: editDraft.artist, album: editDraft.album, duration: track.duration }} onUse={applyLyrics}/>}
            {songEditTab === 'Basics' && <>
            <div className="found-artwork-card">
              {(!artSearchSubmitted || artSearching) && <div className="artwork-search-stage"><div className="artwork-skeleton-strip" aria-hidden="true">{Array.from({ length: 5 }, (_, index) => <span className="artwork-skeleton-block" key={index}/>)}</div><div className="artwork-search-overlay"><div className="art-search-row"><input className="modal-input" aria-label="Search album artwork" value={artQuery} onChange={event => setArtQuery(event.target.value)} onKeyDown={event => event.key === 'Enter' && void searchArtwork()} placeholder="Search artist or album"/><button className="secondary-button" disabled={artSearching} onClick={() => void searchArtwork()}><Search size={14}/>{artSearching ? 'Searching…' : 'Search'}</button></div></div></div>}
              {artSearchSubmitted && !artSearching && <div className="artwork-results-state"><div className="art-search-row artwork-search-inline"><input className="modal-input" aria-label="Search album artwork" value={artQuery} onChange={event => setArtQuery(event.target.value)} onKeyDown={event => event.key === 'Enter' && void searchArtwork()} placeholder="Search artist or album"/><button className="secondary-button" onClick={() => void searchArtwork()}><Search size={14}/> Search</button></div>{artResults.length > 0 ? <div className="found-artwork-grid" aria-label="Found album artwork">{artResults.map(result => <button key={result.id} className={`found-artwork-option ${selectedArtResultId === result.id ? 'selected' : ''}`} onClick={() => selectAlbum(result.id)} aria-pressed={selectedArtResultId === result.id} aria-label={`${result.title} by ${result.artist}${result.kind ? `, ${result.kind}` : ''}`} title={[result.title, result.artist, result.kind].filter(Boolean).join(' · ')}>{withoutCover.includes(result.id) ? <span>{result.title}</span> : <img src={result.cover} alt="" onError={() => setWithoutCover(current => [...current, result.id])}/>}</button>)}</div> : <span className="found-artwork-status" role="status">{artError || 'No album artwork found.'}</span>}</div>}
            </div>
            {artResults.length > 0 && artError && <span className="found-artwork-status" role="status">{artError}</span>}
            <div className="metadata-lookup-heading"><div><strong>Found metadata</strong><small>{metadataEditStatus || (selectedAlbum ? `Selected: ${selectedAlbum.title} by ${selectedAlbum.artist}${selectedAlbum.kind ? ` (${selectedAlbum.kind})` : ''}.${withoutCover.includes(selectedAlbum.id) ? ' It has no cover here.' : ''}` : 'Pick an album above to see its details, or search by this song’s title and artist.')}</small></div><button className="secondary-button metadata-find-button" onClick={() => void seeMetadata()} disabled={metadataEditSearching}><Search size={14}/>{metadataEditSearching ? 'Searching…' : selectedAlbum ? 'See metadata' : 'Find metadata'}</button></div>
            <div className={`metadata-review ${foundKeys.length ? 'has-found-tags' : 'is-empty'}`}><div className="metadata-found-rows">{(['title', 'artist', 'album', 'albumArtist', 'year', 'genre'] as const).map(key => renderFoundMetadataField(key, ({ title: 'Title', artist: 'Artist', album: 'Album', albumArtist: 'Album artist', year: 'Release date', genre: 'Genre' })[key]))}<div className="metadata-found-pair">{renderFoundMetadataField('trackNumber', 'Track #')}{renderFoundMetadataField('trackCount', 'Tracks')}</div><div className="metadata-found-pair">{renderFoundMetadataField('discNumber', 'Disc #')}{renderFoundMetadataField('discCount', 'Discs')}</div>{renderFoundMetadataField('composer', 'Composer')}</div><div className="metadata-review-actions"><button className="secondary-button" onClick={() => void applyAlbumArt()} disabled={!selectedAlbum || withoutCover.includes(selectedAlbum.id) || artLoading}>{artLoading ? 'Loading…' : 'Use album art'}</button><button className="primary-button compact" onClick={applyMetadata} disabled={!foundKeys.length}>Use metadata</button></div></div>
            </>}
          </section>
        </div>
        <div className="modal-actions"><button className="secondary-button" onClick={() => track.file && onDownload(track)} disabled={!track.file}><Download size={14}/> Download tagged MP3</button><button className="secondary-button" onClick={() => onClose()}>Cancel</button><button className="primary-button compact" onClick={() => onSave(editDraft)} disabled={!editDraft.title.trim()}>Save changes</button></div>
      </div>
    </div>
  )
}
