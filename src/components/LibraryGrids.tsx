import { Play } from 'lucide-react'
import type { ArtistImage, Track } from '../types'

/** One song stands for each album. */
export function AlbumGrid({ albums, onOpen }: { albums: Track[]; onOpen: (track: Track) => void }) {
  return <div className="album-grid full-grid">{albums.map(track => <article className="album-card-shell" key={track.album}><button className="album-card" onClick={() => onOpen(track)}><div className="cover-wrap"><img src={track.cover} alt="" loading="lazy"/><span className="cover-play"><Play size={19} fill="currentColor"/></span></div><strong>{track.album}</strong><span>{track.artist}</span></button></article>)}</div>
}

export function ArtistGrid({ artists, images, trackCounts, onOpen }: { artists: string[]; images: Record<string, ArtistImage>; trackCounts: Map<string, number>; onOpen: (artist: string) => void }) {
  return <div className="artist-grid">{artists.map(artist => <article className="artist-card" key={artist}><button className="artist-card-open" onClick={() => onOpen(artist)}><div className="artist-avatar">{images[artist] ? <img src={images[artist].url} alt={artist}/> : <span>{artist.slice(0, 1).toUpperCase()}</span>}</div><strong>{artist}</strong><span>{trackCounts.get(artist)} {trackCounts.get(artist) === 1 ? 'track' : 'tracks'}</span>{images[artist] && <small className="artist-card-credit">{images[artist].custom ? 'Custom image' : 'Wikipedia image'}</small>}</button></article>)}</div>
}
