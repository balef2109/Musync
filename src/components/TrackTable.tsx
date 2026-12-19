import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, CircleAlert, CircleCheck, Clock3, Columns3, LoaderCircle, Heart, ListMinus, ListMusic, ListPlus, Pause, Play, Plus, Search, Trash2, Upload } from 'lucide-react'
import { useDismiss } from '../hooks/useDismiss'
import { formatTime, metaColumnLabels } from '../lib/format'
import type { DownloadMark } from '../lib/downloads'
import type { EditableField, MetaColumn, Playlist, SortDirection, SortField, Track } from '../types'
import { EditableCell } from './EditableCell'
import { SongMenu } from './SongMenu'
import { StarRating } from './StarRating'

const ROWS_PER_STEP = 150
const numberColumns = new Set<MetaColumn>(['year', 'trackNumber', 'discNumber'])

export type TableProps = {
  tracks: Track[]
  favorites: string[]
  currentId: string
  isPlaying: boolean
  onPlay: (track: Track) => void
  onFavorite: (id: string) => void
  onMenu: (id: string | null) => void
  menuTrack: string | null
  onRemove: (id: string) => void
  onEdit?: (id: string) => void
  onRate: (id: string, rating: number) => void
  onRemoveFromPlaylist?: (ids: string[]) => void
  onDownload: (track: Track) => void
  onPlayNext: (id: string) => void
  onEnqueue: (id: string) => void
  onGoToAlbum: (track: Track) => void
  onGoToArtist: (track: Track) => void
  onAddToPlaylist: (id: string | null) => void
  onCreatePlaylist: (trackId: string) => void
  sortField: SortField | null
  sortDirection: SortDirection
  customColumns: MetaColumn[]
  onCustomColumnsChange: (columns: MetaColumn[]) => void
  onSort: (field: SortField) => void
  onUpdateMetadata?: (trackId: string, field: EditableField, value: string) => void
  selectedIds: string[]
  onSelectTrack: (id: string) => void
  onSelectAll: (ids: string[], selected: boolean) => void
  onQueueSelected: (ids: string[]) => void
  onDeleteSelected: (ids: string[]) => void
  onSaveSelected: (playlistId: string, ids: string[]) => void
  onCreatePlaylistSelected: (ids: string[]) => void
  onUploadSelected?: (ids: string[]) => void
  removeLabel?: string
  /** In Downloads, whether each song is on this phone yet. */
  downloadMark?: (id: string) => DownloadMark | null
  /** Songs that can't play right now, such as ones not saved on the phone while offline. They are shown faded. */
  isUnavailable?: (id: string) => boolean
  metadataScanning: boolean
  metadataScanStatus: string
  onScanMissingMetadata?: (ids: string[]) => void
  playlists: Playlist[]
  playlistTarget: string | null
  addToPlaylist: (playlistId: string, trackId: string) => void
  preserveOrder?: boolean
  /** The list has an order of its own that cannot be changed here. */
  fixedOrder?: boolean
  onReorder?: (sourceId: string, targetId: string, placeAfter?: boolean) => void
}

export function TrackTable({
  tracks,
  favorites,
  currentId,
  isPlaying,
  onPlay,
  onFavorite,
  onMenu,
  menuTrack,
  onRemove,
  onEdit,
  onRate,
  onRemoveFromPlaylist,
  onDownload,
  onPlayNext,
  onEnqueue,
  onGoToAlbum,
  onGoToArtist,
  onAddToPlaylist,
  onCreatePlaylist,
  sortField,
  sortDirection,
  customColumns,
  onCustomColumnsChange,
  onSort,
  onUpdateMetadata,
  selectedIds,
  onSelectTrack,
  onSelectAll,
  onQueueSelected,
  onDeleteSelected,
  onSaveSelected,
  onCreatePlaylistSelected,
  onUploadSelected,
  removeLabel = 'Delete',
  downloadMark,
  isUnavailable,
  metadataScanning,
  metadataScanStatus,
  onScanMissingMetadata,
  playlists,
  playlistTarget,
  addToPlaylist,
  preserveOrder = false,
  fixedOrder = false,
  onReorder,
}: TableProps) {
  const [bulkPlaylistOpen, setBulkPlaylistOpen] = useState(false)
  const [columnsOpen, setColumnsOpen] = useState(false)
  const [draggedTrackId, setDraggedTrackId] = useState<string | null>(null)
  const [dragTargetId, setDragTargetId] = useState<string | null>(null)
  const [endDropTarget, setEndDropTarget] = useState(false)
  const rowElementsRef = useRef(new Map<string, HTMLDivElement>())
  const selected = new Set(selectedIds)
  const favoriteIds = new Set(favorites)
  const selectedTracks = tracks.filter(track => selected.has(track.id))
  const allSelected = tracks.length > 0 && selectedTracks.length === tracks.length
  const [rowLimit, setRowLimit] = useState(ROWS_PER_STEP)
  // Reordering needs every row; other lists add rows as you scroll so large libraries stay quick.
  const shownTracks = preserveOrder ? tracks : tracks.slice(0, rowLimit)
  const hasMoreRows = shownTracks.length < tracks.length
  const loadMoreRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!hasMoreRows || !loadMoreRef.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setRowLimit(limit => limit + ROWS_PER_STEP)
    }, { rootMargin: '1200px' })
    observer.observe(loadMoreRef.current)
    return () => observer.disconnect()
  }, [hasMoreRows, rowLimit])
  const commit = ({ id: trackId, readOnly }: Track, field: EditableField) => onUpdateMetadata && !readOnly ? ((value: string) => onUpdateMetadata(trackId, field, value)) : undefined
  const suggestionsFor = (field: EditableField) => [...new Set(tracks.map(track => (field === 'year' ? track.year?.slice(0, 4) : track[field])?.trim()).filter((value): value is string => Boolean(value)))]
  const sortableHeading = (field: SortField, label: string) => preserveOrder || fixedOrder ? <span className="sortable-heading fixed-playlist-heading">{label}</span> : <button className="sortable-heading" onClick={() => onSort(field)} aria-label={`Sort by ${label} ${sortField === field && sortDirection === 'desc' ? 'ascending' : 'descending'}`}>
    {label}{sortField === field ? sortDirection === 'asc' ? <ChevronDown size={12}/> : <ChevronUp size={12}/> : <ChevronDown size={12} className="sort-muted"/>}
  </button>
  const gridColumns = `34px var(--title-column,minmax(170px,1.3fr)) minmax(115px,.9fr) minmax(120px,.9fr) ${customColumns.map(() => 'minmax(90px,.7fr)').join(' ')} 68px var(--actions-column,104px)`
  useDismiss(columnsOpen, '.column-config-wrap', () => setColumnsOpen(false))
  const menuProps = { menuTrack, onMenu, playlistTarget, onAddToPlaylist, playlists, addToPlaylist, onCreatePlaylist, onPlayNext, onEnqueue, onDownload, onGoToAlbum, onGoToArtist, onEdit, onRemoveFromPlaylist, onRemove, removeLabel }
  useDismiss(menuTrack !== null || playlistTarget !== null, '.menu-open .more-wrap', () => { onMenu(null); onAddToPlaylist(null) })
  const columnSelector = <div className="column-config-wrap"><button className="column-config-button" onClick={() => setColumnsOpen(open => !open)} aria-expanded={columnsOpen}><Columns3 size={14}/> Columns {customColumns.length > 0 && <span>{customColumns.length}/4</span>}</button>{columnsOpen && <div className="column-config-menu"><strong>Extra song details</strong><small>Choose up to four columns</small>{(Object.keys(metaColumnLabels) as MetaColumn[]).map(column => <label key={column} className={customColumns.includes(column) ? 'column-option selected' : 'column-option'}><input type="checkbox" checked={customColumns.includes(column)} disabled={!customColumns.includes(column) && customColumns.length >= 4} onChange={event => onCustomColumnsChange(event.target.checked ? [...customColumns, column] : customColumns.filter(item => item !== column))}/>{metaColumnLabels[column]}</label>)}</div>}</div>
  const firstTrackId = tracks[0]?.id
  const lastTrackId = tracks[tracks.length - 1]?.id

  useEffect(() => {
    if (!preserveOrder || !draggedTrackId || !firstTrackId || !lastTrackId) return
    const isAboveFirstTrack = (event: DragEvent) => {
      const firstRow = rowElementsRef.current.get(firstTrackId)
      if (!firstRow) return false
      const bounds = firstRow.getBoundingClientRect()
      return event.clientY <= bounds.top && event.clientX >= bounds.left && event.clientX <= bounds.right
    }
    const isBelowLastTrack = (event: DragEvent) => {
      const lastRow = rowElementsRef.current.get(lastTrackId)
      if (!lastRow) return false
      const bounds = lastRow.getBoundingClientRect()
      return event.clientY >= bounds.bottom && event.clientX >= bounds.left && event.clientX <= bounds.right
    }
    const handleWindowDragOver = (event: DragEvent) => {
      if (isAboveFirstTrack(event)) {
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
        setDragTargetId(firstTrackId)
        setEndDropTarget(false)
        return
      }
      if (!isBelowLastTrack(event)) {
        setEndDropTarget(false)
        setDragTargetId(current => current === firstTrackId ? null : current)
        return
      }
      event.preventDefault()
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
      setDragTargetId(null)
      setEndDropTarget(true)
    }
    const handleWindowDrop = (event: DragEvent) => {
      if (event.defaultPrevented) return
      const dropAtStart = isAboveFirstTrack(event)
      const dropAtEnd = isBelowLastTrack(event)
      if (!dropAtStart && !dropAtEnd) return
      event.preventDefault()
      const sourceId = event.dataTransfer?.getData('text/plain') || draggedTrackId
      const targetId = dropAtStart ? firstTrackId : lastTrackId
      if (sourceId && sourceId !== targetId) onReorder?.(sourceId, targetId, dropAtEnd)
      setDraggedTrackId(null)
      setDragTargetId(null)
      setEndDropTarget(false)
    }
    window.addEventListener('dragover', handleWindowDragOver)
    window.addEventListener('drop', handleWindowDrop)
    return () => {
      window.removeEventListener('dragover', handleWindowDragOver)
      window.removeEventListener('drop', handleWindowDrop)
    }
  }, [preserveOrder, draggedTrackId, firstTrackId, lastTrackId, onReorder])

  return (
    <div className="track-table-wrap">
      {selectedTracks.length > 0 && <div className="bulk-actions"><span><strong>{selectedTracks.length}</strong> selected</span>{onScanMissingMetadata && <button className="secondary-button" disabled={metadataScanning} onClick={() => onScanMissingMetadata(selectedTracks.map(track => track.id))}><Search size={14}/>{metadataScanning ? 'Scanning…' : 'Find missing metadata'}</button>}<button className="secondary-button" onClick={() => onQueueSelected(selectedTracks.map(track => track.id))}><ListMusic size={14}/> Add to queue</button><div className="bulk-playlist-wrap"><button className="secondary-button" onClick={() => setBulkPlaylistOpen(open => !open)}><ListPlus size={14}/> Save to playlist</button>{bulkPlaylistOpen && <div className="bulk-playlist-menu"><strong>Save {selectedTracks.length} songs to</strong>{playlists.map(playlist => <button key={playlist.id} onClick={() => { onSaveSelected(playlist.id, selectedTracks.map(track => track.id)); setBulkPlaylistOpen(false) }}><ListMusic size={14}/>{playlist.name}</button>)}<button className="bulk-new-playlist" onClick={() => { onCreatePlaylistSelected(selectedTracks.map(track => track.id)); setBulkPlaylistOpen(false) }}><Plus size={14}/> New playlist</button></div>}</div>{onUploadSelected && <button className="secondary-button bulk-upload" onClick={() => onUploadSelected(selectedTracks.map(track => track.id))}><Upload size={14}/> Upload to NAS</button>}{onRemoveFromPlaylist && <button className="secondary-button" onClick={() => onRemoveFromPlaylist(selectedTracks.map(track => track.id))}><ListMinus size={14}/> Remove from playlist</button>}<button className="secondary-button bulk-delete" onClick={() => onDeleteSelected(selectedTracks.map(track => track.id))}><Trash2 size={14}/> {removeLabel} selected</button><button className="bulk-clear" onClick={() => onSelectAll(selectedTracks.map(track => track.id), false)}>Clear</button>{metadataScanStatus && <small className="metadata-scan-status">{metadataScanStatus}</small>}</div>}
      <div className={`track-table ${preserveOrder ? 'playlist-track-table' : ''} ${selectedTracks.length ? 'has-selection' : ''}`}>
      <div className="track-table-head" style={{gridTemplateColumns: gridColumns, minWidth: `${694 + customColumns.length * 100}px`}}>
        <span className={`track-index-heading ${selectedTracks.length ? 'has-selection' : ''}`}><span className="track-index-label">#</span><input ref={element => { if (element) element.indeterminate = selectedTracks.length > 0 && !allSelected }} className="track-select-all" type="checkbox" aria-label="Select all songs in this list" aria-checked={selectedTracks.length > 0 && !allSelected ? 'mixed' : allSelected} checked={allSelected} onChange={event => onSelectAll(tracks.map(track => track.id), event.target.checked)}/></span>
        <span>{sortableHeading('title', 'TITLE')}</span>
        <span>{sortableHeading('artist', 'ARTIST')}</span>
        <span>{sortableHeading('album', 'ALBUM')}</span>
        {customColumns.map(column => <span className={`custom-metadata-heading ${numberColumns.has(column) ? 'is-number' : ''}`} title={metaColumnLabels[column]} key={column}>{column === 'rating' ? sortableHeading('rating', 'RATING') : metaColumnLabels[column]}</span>)}
        <span className="time-heading"><Clock3 size={13}/><span className="time-label">TIME</span></span>
        <span className="column-config-cell">{columnSelector}</span>
      </div>

      {shownTracks.map((track, index) => (
        <div
          ref={element => { if (element) rowElementsRef.current.set(track.id, element); else rowElementsRef.current.delete(track.id) }}
          className={`track-row ${currentId === track.id ? 'is-current' : ''} ${selected.has(track.id) ? 'is-selected' : ''} ${draggedTrackId === track.id ? 'is-dragging' : ''} ${dragTargetId === track.id ? 'is-drop-target' : ''} ${isUnavailable?.(track.id) ? 'is-unavailable' : ''}`}
          style={{gridTemplateColumns: gridColumns, minWidth: `${694 + customColumns.length * 100}px`}}
          key={track.id}
          draggable={preserveOrder}
          tabIndex={preserveOrder ? 0 : undefined}
          aria-roledescription={preserveOrder ? 'Draggable playlist song' : undefined}
          aria-label={preserveOrder ? `${track.title}, position ${index + 1}. Use Alt and the arrow keys to reorder.` : undefined}
          onDragStart={event => { if (!preserveOrder) return; setDraggedTrackId(track.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', track.id) }}
          onDragOver={event => { if (!preserveOrder) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDragTargetId(track.id); setEndDropTarget(false) }}
          onDragLeave={event => { if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return; setDragTargetId(current => current === track.id ? null : current) }}
          onDrop={event => { if (!preserveOrder) return; event.preventDefault(); const sourceId = event.dataTransfer.getData('text/plain') || draggedTrackId; if (sourceId && sourceId !== track.id) onReorder?.(sourceId, track.id, false); setDraggedTrackId(null); setDragTargetId(null); setEndDropTarget(false) }}
          onDragEnd={() => { setDraggedTrackId(null); setDragTargetId(null); setEndDropTarget(false) }}
          onKeyDown={event => { if (!preserveOrder || !event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return; event.preventDefault(); const movingDown = event.key === 'ArrowDown'; const target = tracks[index + (movingDown ? 1 : -1)]; if (target) onReorder?.(track.id, target.id, movingDown) }}
        >
          <div className={`track-index-cell ${selected.has(track.id) ? 'is-selected' : ''}`}>
            <span className="track-index-number">{String(index + 1).padStart(2, '0')}</span>
            <input className="track-row-select" type="checkbox" aria-label={`Select ${track.title}`} checked={selected.has(track.id)} onChange={event => { onSelectTrack(track.id); event.currentTarget.blur() }}/>
          </div>

          <div className="track-title-cell">
            <button type="button" className="track-cover-wrap" onClick={() => onPlay(track)} aria-label={`Play ${track.title}`} title={`Play ${track.title}`}><img src={track.cover} alt="" loading="lazy"/><span className="track-cover-play" aria-hidden="true">{currentId === track.id && isPlaying ? <Pause size={15} fill="currentColor"/> : <Play size={15} fill="currentColor"/>}</span></button>
            <span className="track-title-text"><EditableCell value={track.title} field="title" suggestions={() => suggestionsFor('title')} onCommit={commit(track, 'title')}/><small className="track-title-artist">{track.artist}</small></span>
            {downloadMark && <DownloadIcon mark={downloadMark(track.id)}/>}
          </div>

          <span className="track-artist"><EditableCell value={track.artist} field="artist" suggestions={() => suggestionsFor('artist')} onCommit={commit(track, 'artist')}/></span>
          <span className="track-album"><EditableCell value={track.album} field="album" suggestions={() => suggestionsFor('album')} onCommit={commit(track, 'album')}/></span>
          {customColumns.map(column => column === 'rating' ? <span className="track-custom-metadata" key={column}><StarRating track={track} onRate={onRate} size={12}/></span> : <span className={`track-custom-metadata ${numberColumns.has(column) ? 'is-number' : ''}`} key={column}><EditableCell value={column === 'year' ? track.year?.slice(0, 4) : track[column]} field={column} suggestions={() => suggestionsFor(column)} onCommit={commit(track, column)}/></span>)}
          <span className="track-duration"><span className="track-duration-label">{track.duration ? formatTime(track.duration) : '—'}</span></span>

          <div className={`track-actions ${menuTrack === track.id || playlistTarget === track.id ? 'menu-open' : ''}`}>
            <button
              className={`row-action ${favoriteIds.has(track.id) ? 'liked' : ''}`}
              onClick={() => onFavorite(track.id)}
              aria-label={`Favorite ${track.title}`} title={`Favorite ${track.title}`}
              aria-pressed={favoriteIds.has(track.id)}
            >
              <Heart size={16} fill={favoriteIds.has(track.id) ? 'currentColor' : 'none'}/>
            </button>

            <SongMenu track={track} {...menuProps}/>
          </div>
        </div>
      ))}
      {hasMoreRows && <div ref={loadMoreRef} className="track-rows-more" aria-hidden="true"/>}
      {preserveOrder && tracks.length > 0 && <div className={`playlist-end-drop-zone ${endDropTarget ? 'active' : ''}`} style={{minWidth: `${694 + customColumns.length * 100}px`}} aria-label="Drop here to move song to the end of the playlist" onDragOver={event => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDragTargetId(null); setEndDropTarget(true) }} onDragLeave={event => { if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return; setEndDropTarget(false) }} onDrop={event => { event.preventDefault(); const sourceId = event.dataTransfer.getData('text/plain') || draggedTrackId; const lastTrack = tracks[tracks.length - 1]; if (sourceId && lastTrack && sourceId !== lastTrack.id) onReorder?.(sourceId, lastTrack.id, true); setDraggedTrackId(null); setDragTargetId(null); setEndDropTarget(false) }}/>} 
      </div>
    </div>
  )
}

const downloadLabels = { saved: 'Saved on this phone', saving: 'Saving now', waiting: 'Waiting to be saved', failed: 'Could not be saved' }
function DownloadIcon({ mark }: { mark: DownloadMark | null }) {
  if (!mark) return null
  const Icon = { saved: CircleCheck, saving: LoaderCircle, waiting: Clock3, failed: CircleAlert }[mark]
  return <span className={`download-mark is-${mark}`} role="img" aria-label={downloadLabels[mark]} title={downloadLabels[mark]}><Icon size={14}/></span>
}
