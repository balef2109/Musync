import { useState, type CSSProperties } from 'react'
import { Disc3, Download, Heart, ListMusic, ListPlus, MoreHorizontal, Music2, Pause, Play, Plus, Repeat, Shuffle, SkipBack, SkipForward, Trash2, UserRound, Volume2, VolumeX } from 'lucide-react'
import { useDismiss } from '../hooks/useDismiss'
import type { Player } from '../hooks/usePlayback'
import { formatTime } from '../lib/format'
import type { Playlist, Track } from '../types'

type PlayerBarProps = {
  player: Player
  /** On phones, every control is shown on Now Playing and only a small player elsewhere. */
  isFull: boolean
  isFavorite: boolean
  playlists: Playlist[]
  showQueue: boolean
  onToggleQueue: () => void
  onOpenNowPlaying: () => void
  onFavorite: (id: string) => void
  onDownload: (track: Track) => void
  onSaveToPlaylist: (playlistId: string, trackId: string) => void
  onCreatePlaylist: (trackId: string) => void
  onGoToAlbum: (track: Track) => void
  onGoToArtist: (track: Track) => void
  onEdit?: (id: string) => void
  onRemove: (id: string) => void
  removeLabel: string
}

export function PlayerBar({ player, isFull, isFavorite, playlists, showQueue, onToggleQueue, onOpenNowPlaying, onFavorite, onDownload, onSaveToPlaylist, onCreatePlaylist, onGoToAlbum, onGoToArtist, onEdit, onRemove, removeLabel }: PlayerBarProps) {
  const { currentTrack, isPlaying, shuffle, repeat, progress, duration, volume } = player
  const [showPlayerMenu, setShowPlayerMenu] = useState(false)
  const [showPlayerPlaylistMenu, setShowPlayerPlaylistMenu] = useState(false)
  useDismiss(showPlayerMenu, '.player-more-wrap', () => { setShowPlayerMenu(false); setShowPlayerPlaylistMenu(false) })
  return (
    <footer className={`player-bar ${isFull ? 'is-full' : ''} ${currentTrack ? '' : 'is-empty'}`}>
      <div className="mini-progress" aria-hidden="true"><i style={{ width: `${duration ? progress / duration * 100 : 0}%` }}/></div>
      <div className="now-playing">
        {currentTrack && <><button className="now-cover-button" onClick={() => onOpenNowPlaying()} aria-label="Open Now Playing" title="Open Now Playing"><img className="now-cover" src={currentTrack.cover} alt=""/></button><div className="now-meta"><strong>{currentTrack.title}</strong><span>{currentTrack.artist}</span></div><button className={`player-heart ${isFavorite ? 'liked' : ''}`} onClick={() => onFavorite(currentTrack.id)} aria-label="Favorite" title="Favorite"><Heart size={17} fill={isFavorite ? 'currentColor' : 'none'}/></button></>}
      </div>
      <div className="player-center">
        <div className="transport-controls"><button className={`player-control shuffle-control ${shuffle ? 'selected' : ''}`} onClick={player.toggleShuffle} aria-label="Shuffle" title="Shuffle"><Shuffle size={17}/></button><button className="player-control previous-control" onClick={player.previous} aria-label="Previous" title="Previous"><SkipBack size={19} fill="currentColor"/></button><button className="play-button" onClick={player.toggle} aria-label={isPlaying ? 'Pause' : 'Play'} title={isPlaying ? 'Pause' : 'Play'}>{isPlaying ? <Pause size={19} fill="currentColor"/> : <Play size={19} fill="currentColor"/>}</button><button className="player-control next-control" onClick={() => player.next(true)} aria-label="Next" title="Next"><SkipForward size={19} fill="currentColor"/></button><button className={`player-control repeat-control ${repeat ? 'selected' : ''}`} onClick={player.toggleRepeat} aria-label="Repeat" title="Repeat"><Repeat size={17}/></button></div>
        <div className="progress-row"><span>{formatTime(progress)}</span><input className="range progress-range" type="range" min="0" max={duration || 100} value={Math.min(progress, duration || 100)} onChange={event => player.seek(Number(event.target.value))} style={{'--range-progress': `${duration ? progress / duration * 100 : 0}%`} as CSSProperties}/><span>{formatTime(duration || currentTrack?.duration || 0)}</span></div>
      </div>
      <div className="player-extras"><button className={`player-control queue-toggle ${showQueue ? 'selected' : ''}`} onClick={() => onToggleQueue()} aria-label="Queue" title="Queue"><ListMusic size={18}/></button><div className="volume-control"><button className="volume-toggle" onClick={player.toggleMute} aria-label={volume === 0 ? 'Turn sound on' : 'Turn sound off'} title={volume === 0 ? 'Turn sound on' : 'Turn sound off'}>{volume === 0 ? <VolumeX size={17}/> : <Volume2 size={17}/>}</button><input className="range volume-range" type="range" min="0" max="1" step="0.01" value={volume} onChange={event => player.setVolume(Number(event.target.value))} style={{'--range-progress': `${volume * 100}%`} as CSSProperties}/></div><div className="player-more-wrap"><button className={`icon-button player-more ${showPlayerMenu ? 'selected' : ''}`} aria-label="More options" title="More options" aria-expanded={showPlayerMenu} onClick={() => { setShowPlayerMenu(open => !open); setShowPlayerPlaylistMenu(false) }}><MoreHorizontal size={19}/></button>{showPlayerMenu && currentTrack && <div className="track-menu player-track-menu"><button onClick={() => { player.enqueue([currentTrack.id]); setShowPlayerMenu(false) }}><ListMusic size={14}/> Add to queue</button><button onClick={() => { onDownload(currentTrack); setShowPlayerMenu(false) }}><Download size={14}/> Download</button><div className="player-save-wrap"><button onClick={() => setShowPlayerPlaylistMenu(open => !open)}><ListPlus size={14}/> Save to playlist</button>{showPlayerPlaylistMenu && <div className="player-playlist-menu"><strong>Save to playlist</strong>{playlists.map(playlist => <button key={playlist.id} onClick={() => { onSaveToPlaylist(playlist.id, currentTrack.id); setShowPlayerMenu(false); setShowPlayerPlaylistMenu(false) }}><ListMusic size={14}/>{playlist.name}</button>)}<button className="new-playlist-option" onClick={() => { onCreatePlaylist(currentTrack.id); setShowPlayerMenu(false); setShowPlayerPlaylistMenu(false) }}><Plus size={14}/> New playlist</button></div>}</div><button onClick={() => { onGoToAlbum(currentTrack); setShowPlayerMenu(false) }}><Disc3 size={14}/> Go to album</button><button onClick={() => { onGoToArtist(currentTrack); setShowPlayerMenu(false) }}><UserRound size={14}/> Go to artist</button>{onEdit && <button onClick={() => { onEdit(currentTrack.id); setShowPlayerMenu(false) }}><Music2 size={14}/> Edit details & artwork</button>}<button className="danger-action" onClick={() => { onRemove(currentTrack.id); setShowPlayerMenu(false) }}><Trash2 size={14}/> {removeLabel} song</button></div>}</div></div>
    </footer>
  )
}
