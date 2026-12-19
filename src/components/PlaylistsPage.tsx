import { useRef } from 'react'
import { ArrowDownToLine, Download, FileUp, HardDrive, Heart, ListFilter, ListMusic, Plus, Trash2 } from 'lucide-react'
import { isDownloads } from '../lib/downloads'
import type { Playlist } from '../types'

const countLabel = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'song' : 'songs'}`

type PlaylistsPageProps = {
  /** Each playlist with the number of its songs that are in the library, and the first one's cover. */
  playlists: Array<{ playlist: Playlist; count: number; cover?: string }>
  favoriteCount: number
  onOpenFavorites: () => void
  /** Only when Musync runs without its own server. */
  onOpenNasLibrary?: () => void
  onOpen: (id: string) => void
  onCreate: () => void
  onImport: (file: File | undefined) => void
  onExport: (id: string) => void
  onDelete: (playlist: Playlist) => void
  /** The switch that saves Downloads on this phone. Off and greyed out where songs can't be saved. */
  downloadsSwitch: { on: boolean; unavailable: boolean; disabled: boolean; note: string; onChange: (on: boolean) => void }
}

/** Small screens have no sidebar list, so the Playlists tab opens this page. */
export function PlaylistsPage({ playlists, favoriteCount, onOpenFavorites, onOpenNasLibrary, onOpen, onCreate, onImport, onExport, onDelete, downloadsSwitch }: PlaylistsPageProps) {
  const fileRef = useRef<HTMLInputElement>(null)
  return <div className="playlists-page">
    <section className="page-heading">
      <div><span className="section-kicker">YOUR COLLECTION</span><h1>Playlists</h1></div>
      <div className="heading-actions">
        <button className="secondary-button" onClick={() => fileRef.current?.click()}><FileUp size={15}/> Import playlist</button>
        <button className="primary-button compact" onClick={onCreate}><Plus size={15}/> New playlist</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => { onImport(event.target.files?.[0]); event.target.value = '' }}/>
      </div>
    </section>
    <ul className="playlist-rows">
      <li><button className="playlist-row" onClick={onOpenFavorites}><span className="playlist-row-cover is-favorites"><Heart size={22} fill="currentColor"/></span><span className="playlist-row-text"><strong>Favorites</strong><small>{countLabel(favoriteCount)}</small></span></button></li>
      {onOpenNasLibrary && <li><button className="playlist-row" onClick={onOpenNasLibrary}><span className="playlist-row-cover"><HardDrive size={22}/></span><span className="playlist-row-text"><strong>NAS Library</strong></span></button></li>}
      {playlists.map(({ playlist, count, cover }) => <li key={playlist.id}>
        <button className="playlist-row" onClick={() => onOpen(playlist.id)}><span className="playlist-row-cover">{cover ? <img src={cover} alt="" loading="lazy"/> : isDownloads(playlist) ? <ArrowDownToLine size={22}/> : playlist.rules ? <ListFilter size={22}/> : <ListMusic size={22}/>}</span><span className="playlist-row-text"><strong>{playlist.name}</strong><small>{countLabel(count)}{playlist.rules && ' · Smart'}</small></span></button>
        {isDownloads(playlist)
          ? <label className="row-switch" title={downloadsSwitch.note}><input type="checkbox" role="switch" checked={downloadsSwitch.on} disabled={downloadsSwitch.disabled} aria-disabled={downloadsSwitch.unavailable || undefined} onChange={event => downloadsSwitch.onChange(event.target.checked)} aria-label="Save Downloads on this phone" aria-description={downloadsSwitch.note}/><span className="switch-track" aria-hidden="true"/></label>
          : <button className="icon-button" onClick={() => onExport(playlist.id)} aria-label={`Export ${playlist.name}`} title="Export playlist"><Download size={17}/></button>}
        {!isDownloads(playlist) && <button className="icon-button playlist-delete" onClick={() => onDelete(playlist)} aria-label={`Delete ${playlist.name}`} title="Delete playlist"><Trash2 size={17}/></button>}
      </li>)}
    </ul>
    {playlists.length === 0 && <p className="playlists-hint">Playlists you make will appear here.</p>}
  </div>
}
