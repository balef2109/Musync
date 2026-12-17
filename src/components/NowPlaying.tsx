import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Check, Download, Heart, ListMusic, ListPlus, MicVocal, Pencil, Plus } from 'lucide-react'
import { useDismiss } from '../hooks/useDismiss'
import type { Player } from '../hooks/usePlayback'
import type { Playlist, Track } from '../types'
import { Lyrics } from './Lyrics'
import { ScrollingText } from './ScrollingText'
import { StarRating } from './StarRating'

type NowPlayingProps = {
  player: Player
  currentTrack: Track
  isFavorite: boolean
  playlists: Playlist[]
  onFavorite: (id: string) => void
  onGoToAlbum: (track: Track) => void
  onGoToArtist: (track: Track) => void
  onRate: (id: string, rating: number) => void
  onDownload: (track: Track) => void
  onSaveToPlaylist: (playlistId: string, trackId: string) => void
  onCreatePlaylist: (trackId: string) => void
  loadLyrics?: (id: string) => Promise<string>
  onSaveLyrics?: (track: Track, lyrics: string) => Promise<unknown>
  onEdit?: (id: string) => void
}

const PLAYLIST_MENU_WIDTH = 220

export function NowPlaying({ player, currentTrack, isFavorite, playlists, onFavorite, onGoToAlbum, onGoToArtist, onRate, onDownload, onSaveToPlaylist, onCreatePlaylist, loadLyrics, onSaveLyrics, onEdit }: NowPlayingProps) {
  const [showLyrics, setShowLyrics] = useState(false)
  /** How far along the buttons the playlist menu opens, or null while it is closed. */
  const [playlistMenuAt, setPlaylistMenuAt] = useState<number | null>(null)
  const showPlaylists = playlistMenuAt !== null
  /** The action that just worked, confirmed on its button for a moment. */
  const [done, setDone] = useState<{ action: 'queue' | 'playlist'; trackId: string } | null>(null)
  const actionsRef = useRef<HTMLDivElement>(null)
  const rowRef = useRef<HTMLDivElement>(null)
  const [hidden, setHidden] = useState({ before: false, after: false })
  const isDone = (action: 'queue' | 'playlist') => done?.action === action && done.trackId === currentTrack.id

  useEffect(() => {
    if (!done) return
    const timer = window.setTimeout(() => setDone(null), 1800)
    return () => window.clearTimeout(timer)
  }, [done])

  useDismiss(showPlaylists, '.now-playing-playlist-menu, .playlist-menu-toggle', () => setPlaylistMenuAt(null))
  useEffect(() => {
    if (!showPlaylists) return
    const close = () => setPlaylistMenuAt(null)
    window.addEventListener('resize', close)
    return () => window.removeEventListener('resize', close)
  }, [showPlaylists])

  /** Fade the ends of the button row that have more to scroll to. */
  const checkRow = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    const before = row.scrollLeft > 2
    const after = row.scrollLeft + row.clientWidth < row.scrollWidth - 2
    setHidden(current => current.before === before && current.after === after ? current : { before, after })
  }, [])
  useLayoutEffect(() => {
    checkRow()
    const observer = new ResizeObserver(checkRow)
    if (rowRef.current) for (const element of [rowRef.current, ...rowRef.current.children]) observer.observe(element)
    return () => observer.disconnect()
  }, [checkRow])

  const togglePlaylists = (button: HTMLElement) => {
    if (showPlaylists || !actionsRef.current) { setPlaylistMenuAt(null); return }
    const area = actionsRef.current.getBoundingClientRect()
    setPlaylistMenuAt(Math.max(0, Math.min(button.getBoundingClientRect().left - area.left, area.width - PLAYLIST_MENU_WIDTH)))
  }

  return <section className="now-playing-page"><div className="now-playing-layout">
    <div className="now-playing-art-space"><div className={`now-playing-art-wrap ${showLyrics ? 'shows-lyrics' : ''}`}>
      <img className="now-playing-art" src={currentTrack.cover} alt={`${currentTrack.album} album artwork`}/>
      {showLyrics && <Lyrics key={currentTrack.id} track={currentTrack} progress={player.progress} onSeek={player.seek} loadLyrics={loadLyrics} onSave={onSaveLyrics}/>}
      <button className={`now-playing-favorite ${isFavorite ? 'selected' : ''}`} onClick={() => onFavorite(currentTrack.id)} aria-label="Favorite" aria-pressed={isFavorite} title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}><Heart size={19} fill={isFavorite ? 'currentColor' : 'none'}/></button>
    </div></div>
    <div className="now-playing-details">
      <span className="section-kicker">NOW PLAYING</span>
      <h1><ScrollingText text={currentTrack.title}/></h1>
      <button className="now-playing-link" title={currentTrack.artist} onClick={() => onGoToArtist(currentTrack)}>{currentTrack.artist}</button>
      <button className="now-playing-link album-link" title={currentTrack.album} onClick={() => onGoToAlbum(currentTrack)}>{currentTrack.album}</button>
      <StarRating track={currentTrack} onRate={onRate} size={18}/>
      <div className="now-playing-actions" ref={actionsRef}>
        <div className={`now-playing-pills ${hidden.before ? 'more-before' : ''} ${hidden.after ? 'more-after' : ''}`} ref={rowRef} onScroll={() => { checkRow(); setPlaylistMenuAt(null) }} onWheel={event => { if (!event.deltaX && rowRef.current) rowRef.current.scrollLeft += event.deltaY }}>
          <button className={showLyrics ? 'selected' : ''} aria-pressed={showLyrics} onClick={() => setShowLyrics(shown => !shown)}><MicVocal size={15}/> Lyrics</button>
          <button onClick={() => { player.enqueue([currentTrack.id]); setDone({ action: 'queue', trackId: currentTrack.id }) }}>{isDone('queue') ? <Check size={15}/> : <ListMusic size={15}/>}<span aria-live="polite">{isDone('queue') ? 'In queue' : 'Add to queue'}</span></button>
          <button onClick={() => onDownload(currentTrack)}><Download size={15}/> Download</button>
          <button className={`playlist-menu-toggle ${showPlaylists ? 'selected' : ''}`} aria-expanded={showPlaylists} onClick={event => togglePlaylists(event.currentTarget)}>{isDone('playlist') ? <Check size={15}/> : <ListPlus size={15}/>}<span aria-live="polite">{isDone('playlist') ? 'Saved' : 'Save to playlist'}</span></button>
          {onEdit && <button onClick={() => onEdit(currentTrack.id)}><Pencil size={15}/> Edit details & artwork</button>}
        </div>
        {showPlaylists && <div className="player-playlist-menu now-playing-playlist-menu" style={{ left: playlistMenuAt, width: PLAYLIST_MENU_WIDTH }}><strong>Save to playlist</strong>{playlists.map(playlist => <button key={playlist.id} title={playlist.name} onClick={() => { onSaveToPlaylist(playlist.id, currentTrack.id); setPlaylistMenuAt(null); setDone({ action: 'playlist', trackId: currentTrack.id }) }}><ListMusic size={14}/><span>{playlist.name}</span></button>)}<button className="new-playlist-option" onClick={() => { onCreatePlaylist(currentTrack.id); setPlaylistMenuAt(null) }}><Plus size={14}/> New playlist</button></div>}
      </div>
    </div>
  </div></section>
}
