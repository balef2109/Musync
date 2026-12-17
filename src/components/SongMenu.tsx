import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { Disc3, Download, Heart, ListMinus, ListMusic, ListPlus, MoreHorizontal, MoreVertical, Music2, Plus, SkipForward, Trash2, UserRound } from 'lucide-react'
import type { Playlist, Track } from '../types'

export type SongMenuProps = {
  /** The song whose menu is open, and the one being saved to a playlist. */
  menuTrack: string | null
  onMenu: (id: string | null) => void
  playlistTarget: string | null
  onAddToPlaylist: (id: string | null) => void
  playlists: Playlist[]
  addToPlaylist: (playlistId: string, trackId: string) => void
  onCreatePlaylist: (trackId: string) => void
  onPlayNext: (id: string) => void
  onEnqueue: (id: string) => void
  onDownload: (track: Track) => void
  onGoToAlbum: (track: Track) => void
  onGoToArtist: (track: Track) => void
  onEdit?: (id: string) => void
  onRemoveFromPlaylist?: (ids: string[]) => void
  onRemove: (id: string) => void
  removeLabel?: string
}

type ExtraProps = {
  track: Track
  verticalDots?: boolean
  /** Only where there is no heart beside the menu. */
  isFavorite?: boolean
  onFavorite?: (id: string) => void
}

/** Opens beside its button and above everything else, so a list or card cannot cut it off. */
function FloatingPanel({ className, onClose, children }: { className: string; onClose: () => void; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useLayoutEffect(() => { closeRef.current = onClose })
  useLayoutEffect(() => {
    const panel = panelRef.current
    const button = panel?.parentElement?.querySelector('button')
    if (!panel || !button) return
    panel.showPopover()
    const playerTop = document.querySelector('.player-bar')?.getBoundingClientRect().top || window.innerHeight
    const lowest = Math.min(playerTop, window.innerHeight) - 8
    panel.style.maxHeight = `${lowest - 10}px`
    const { right, bottom } = button.getBoundingClientRect()
    panel.style.left = `${Math.max(10, right - panel.offsetWidth)}px`
    panel.style.top = `${Math.max(10, Math.min(bottom + 4, lowest - panel.offsetHeight))}px`
    const close = () => closeRef.current()
    window.addEventListener('scroll', close, { passive: true })
    window.addEventListener('resize', close)
    return () => { window.removeEventListener('scroll', close); window.removeEventListener('resize', close) }
  }, [])
  return <div ref={panelRef} popover="manual" className={`${className} is-floating`}>{children}</div>
}

export function SongMenu({ track, menuTrack, onMenu, playlistTarget, onAddToPlaylist, playlists, addToPlaylist, onCreatePlaylist, onPlayNext, onEnqueue, onDownload, onGoToAlbum, onGoToArtist, onEdit, onRemoveFromPlaylist, onRemove, removeLabel = 'Delete', verticalDots, isFavorite, onFavorite }: SongMenuProps & ExtraProps) {
  const isOpen = menuTrack === track.id
  const isSaving = playlistTarget === track.id
  const panel = (className: string, children: ReactNode) => <FloatingPanel key={className} className={className} onClose={() => { onMenu(null); onAddToPlaylist(null) }}>{children}</FloatingPanel>
  /** Left open, the menu would stay on top of the window an action opens. */
  const act = (action: () => void) => () => { onMenu(null); action() }

  return <div className="more-wrap">
    <button className="row-action" onClick={() => { onAddToPlaylist(null); onMenu(isOpen || isSaving ? null : track.id) }} aria-expanded={isOpen || isSaving} aria-label={`More options for ${track.title}`} title={`More options for ${track.title}`}>{verticalDots ? <MoreVertical size={18}/> : <MoreHorizontal size={18}/>}</button>
    {isOpen && panel('track-menu', <>
      <button onClick={act(() => onPlayNext(track.id))}><SkipForward size={14}/> Play next</button>
      <button onClick={act(() => onEnqueue(track.id))}><ListMusic size={14}/> Add to queue</button>
      {onFavorite && <button onClick={act(() => onFavorite(track.id))}><Heart size={14} fill={isFavorite ? 'currentColor' : 'none'}/> {isFavorite ? 'Remove from favorites' : 'Add to favorites'}</button>}
      <button onClick={act(() => onDownload(track))}><Download size={14}/> Download</button>
      <button onClick={act(() => onAddToPlaylist(track.id))}><ListPlus size={14}/> Save to playlist</button>
      <button onClick={act(() => onGoToAlbum(track))}><Disc3 size={14}/> Go to album</button>
      <button onClick={act(() => onGoToArtist(track))}><UserRound size={14}/> Go to artist</button>
      {onEdit && !track.readOnly && <button onClick={act(() => onEdit(track.id))}><Music2 size={14}/> Edit details & artwork</button>}
      {onRemoveFromPlaylist && <button onClick={act(() => onRemoveFromPlaylist([track.id]))}><ListMinus size={14}/> Remove from playlist</button>}
      <button className="danger-action" onClick={act(() => onRemove(track.id))}><Trash2 size={14}/> {track.readOnly ? 'Hide' : removeLabel} song</button>
    </>)}
    {isSaving && panel('playlist-popover', <>
      <strong>Save to playlist</strong>
      {playlists.map(playlist => <button key={playlist.id} onClick={() => addToPlaylist(playlist.id, track.id)}><ListMusic size={14}/> {playlist.name}</button>)}
      {playlists.length === 0 && <small>Create a playlist first.</small>}
      <button className="new-playlist-option" onClick={() => onCreatePlaylist(track.id)}><Plus size={14}/> New playlist</button>
    </>)}
  </div>
}
