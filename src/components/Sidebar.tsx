import { useRef, useState, type CSSProperties } from 'react'
import { ArrowDownToLine, AudioLines, Disc3, Download, FileUp, HardDrive, Heart, Home, LibraryBig, ListFilter, ListMusic, Mic, Music2, Plus, Settings, Trash2 } from 'lucide-react'
import { useDismiss } from '../hooks/useDismiss'
import { isPhoneSize } from '../lib/phone'
import { isDownloads } from '../lib/downloads'
import type { Playlist } from '../types'

const navItems = [
  { label: 'Home', icon: Home },
  { label: 'Songs', icon: Music2 },
  { label: 'Albums', icon: Disc3 },
  { label: 'Artists', icon: Mic },
  { label: 'Favorites', icon: Heart },
  { label: 'NAS Library', icon: HardDrive },
]

/** On phones these are on the Playlists page, where there is room for them. */
const libraryItems = ['Favorites', 'NAS Library']

type SidebarProps = {
  collapsed: boolean
  onToggleCollapsed: () => void
  activeNav: string
  activePlaylist: string | null
  playlists: Playlist[]
  favoriteCount: number
  libraryStatus: string
  accountName?: string
  onOpenSettings?: () => void
  onNavigate: (label: string) => void
  onOpenPlaylist: (id: string) => void
  onCreatePlaylist: () => void
  onImportPlaylist: (file: File | undefined) => void
  onExportPlaylist: (id: string) => void
  onDeletePlaylist: (playlist: Playlist) => void
  /** Saves Downloads on this phone. Greyed out where songs can't be saved. */
  downloadsSwitch: { on: boolean; unavailable: boolean; disabled: boolean; note: string; onChange: (on: boolean) => void }
}

export function Sidebar({ collapsed, onToggleCollapsed, activeNav, activePlaylist, playlists, favoriteCount, libraryStatus, accountName, onOpenSettings, onNavigate, onOpenPlaylist, onCreatePlaylist, onImportPlaylist, onExportPlaylist, onDeletePlaylist, downloadsSwitch }: SidebarProps) {
  const playlistInputRef = useRef<HTMLInputElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)
  /** Where the collapsed sidebar's playlist menu opens, or null while it is closed. */
  const [menuTop, setMenuTop] = useState<number | null>(null)
  const closeMenu = () => setMenuTop(null)
  useDismiss(menuTop !== null, '.playlist-flyout, .playlist-menu-button, .delete-confirm-backdrop', byEscape => { closeMenu(); if (byEscape) menuButtonRef.current?.focus() })
  const playlistActions = <div className="sidebar-playlist-actions"><button className="icon-button tiny" onClick={() => { closeMenu(); playlistInputRef.current?.click() }} aria-label="Import playlist" title="Import playlist"><FileUp size={15} /></button><button className="icon-button tiny" onClick={() => { closeMenu(); onCreatePlaylist() }} aria-label="Create playlist" title="Create playlist"><Plus size={16} /></button></div>
  const playlistItems = <>
        {playlists.map(playlist => <div className={`playlist-item ${isDownloads(playlist) ? 'has-switch' : ''}`} key={playlist.id}><button className={`nav-item playlist-link ${activeNav === 'Playlist' && activePlaylist === playlist.id ? 'active' : ''}`} onClick={() => { closeMenu(); onOpenPlaylist(playlist.id) }} aria-label={playlist.name} title={playlist.rules ? `${playlist.name} (smart playlist)` : playlist.name}>{isDownloads(playlist) ? <ArrowDownToLine size={18}/> : playlist.rules ? <ListFilter size={18}/> : <ListMusic size={18}/>}<span>{playlist.name}</span></button>{isDownloads(playlist) ? <label className="row-switch side-switch" title={downloadsSwitch.note}><input type="checkbox" role="switch" checked={downloadsSwitch.on} disabled={downloadsSwitch.disabled} aria-disabled={downloadsSwitch.unavailable || undefined} onChange={event => downloadsSwitch.onChange(event.target.checked)} aria-label="Save Downloads on this phone" aria-description={downloadsSwitch.note}/><span className="switch-track" aria-hidden="true"/></label>
          : <div className="playlist-item-actions"><button className="icon-button tiny" onClick={() => onExportPlaylist(playlist.id)} aria-label={`Export ${playlist.name}`} title="Export playlist"><Download size={13}/></button>{!isDownloads(playlist) && <button className="icon-button tiny playlist-delete" onClick={() => onDeletePlaylist(playlist)} aria-label={`Delete ${playlist.name}`} title="Delete playlist"><Trash2 size={13}/></button>}</div>}</div>)}
        {playlists.length === 0 && <p className="empty-side">No playlists yet</p>}
  </>
  return (
    <><aside className="sidebar">
      <div className="sidebar-top"><button type="button" className="brand brand-home" onClick={() => { onNavigate('Home'); window.scrollTo(0, 0) }} aria-label="Musync home" title="Musync home"><span className="brand-mark"><AudioLines size={20} strokeWidth={2.5} /></span><span className="brand-name">musync<span className="brand-period">.</span></span></button></div>
      <div className="sidebar-label">MENU</div>
      <nav className="main-nav">
        {navItems.filter(item => !accountName || item.label !== 'NAS Library').map(item => {
          const Icon = item.icon
          return <button key={item.label} className={`nav-item ${activeNav === item.label ? 'active' : ''} ${libraryItems.includes(item.label) ? 'in-library-menu' : ''}`} onClick={() => onNavigate(item.label)} aria-label={item.label} aria-current={activeNav === item.label ? 'page' : undefined} title={item.label}>
            <Icon size={18} /><span>{item.label}</span>
            {item.label === 'Favorites' && <span className="nav-count">{favoriteCount}</span>}
          </button>
        })}
      </nav>
      <div className="sidebar-divider" />
      <button ref={menuButtonRef} className={`nav-item playlist-menu-button ${activeNav === 'Playlist' || activeNav === 'Playlists' ? 'active' : ''} ${libraryItems.includes(activeNav) ? 'has-active' : ''} ${menuTop !== null ? 'open' : ''}`} onClick={event => { if (isPhoneSize()) { closeMenu(); onNavigate('Playlists') } else setMenuTop(menuTop === null ? event.currentTarget.getBoundingClientRect().top : null) }} aria-expanded={menuTop !== null ? true : undefined} aria-label="Playlists" title="Playlists"><ListMusic className="playlists-icon" size={18}/><LibraryBig className="library-icon" size={18}/><span>Playlists</span></button>
      {menuTop !== null && <div className="playlist-flyout" role="dialog" aria-label="Your playlists" style={{ '--menu-top': `${menuTop}px` } as CSSProperties}>
        <div className="playlist-flyout-heading"><strong>Your playlists</strong>{playlistActions}</div><div className="playlist-flyout-list">{playlistItems}</div></div>}
      <div className="sidebar-heading"><span className="sidebar-label">YOUR PLAYLISTS</span>{playlistActions}</div>
      <input ref={playlistInputRef} type="file" accept="application/json,.json" hidden onChange={event => { onImportPlaylist(event.target.files?.[0]); event.target.value = '' }} />
      <div className="playlist-nav">
        {playlistItems}
      </div>
      <div className="sidebar-bottom">
        {!accountName && <p className="sidebar-status">{libraryStatus}</p>}
          {accountName && <button className={`profile-button ${activeNav === 'Settings' ? 'active' : ''}`} aria-current={activeNav === 'Settings' ? 'page' : undefined} onClick={onOpenSettings} aria-label="Open settings" title="Open settings"><div className="avatar">{accountName.slice(0, 1).toUpperCase()}</div><div className="profile-text"><strong>{accountName}</strong><span title={libraryStatus}>{libraryStatus}</span></div><Settings size={17}/></button>}
      </div>
    </aside>
    <button type="button" className="sidebar-edge" onClick={onToggleCollapsed} aria-expanded={!collapsed} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}/></>
  )
}
