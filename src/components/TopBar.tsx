import { useEffect, useMemo, useRef, useState, type KeyboardEvent as InputKeyEvent } from 'react'
import { AudioLines, FolderOpen, HardDrive, Search, SlidersHorizontal, Upload, X } from 'lucide-react'
import { useDismiss } from '../hooks/useDismiss'
import { activeFilters, type SongFilters } from '../lib/filters'
import { searchLibrary, suggestionId, type Suggestion } from '../lib/search'
import type { ArtistImage, Track } from '../types'
import { FilterPanel } from './FilterPanel'
import { SearchSuggestions } from './SearchSuggestions'

type TopBarProps = { title: string; 
  /** What is typed in the box. Nothing else changes until `onSubmitSearch`. */
  searchText: string
  onSearchText: (value: string) => void
  onSubmitSearch: (value: string) => void
  artistImages: Record<string, ArtistImage>
  onOpenAlbum: (track: Track) => void
  onOpenArtist: (artist: string) => void
  onPlaySong: (track: Track, matches: Track[]) => void
  filters: SongFilters; onFilter: (filters: SongFilters) => void; tracks: Track[]; matchCount: number; onConnectNas?: () => void; onImport?: () => void; /** For people with their own NAS profile. */ onChooseFolder?: () => void; accountName?: string; onOpenSettings: () => void; isSettings: boolean; onGoHome: () => void }

const isMac = /mac|iphone|ipad/i.test(navigator.userAgent)

export function TopBar({ title, searchText, onSearchText, onSubmitSearch, artistImages, onOpenAlbum, onOpenArtist, onPlaySong, filters, onFilter, tracks, matchCount, onConnectNas, onImport, onChooseFolder, accountName, onOpenSettings, isSettings, onGoHome }: TopBarProps) {
  const searchRef = useRef<HTMLInputElement>(null)
  const filterButtonRef = useRef<HTMLButtonElement>(null)
  const [showFilters, setShowFilters] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const text = searchText.trim()
  const matches = useMemo(() => showSuggestions && text ? searchLibrary(tracks, text) : null, [showSuggestions, text, tracks])
  const suggestions: Suggestion[] = matches ? [
    ...matches.artists.slice(0, 2).map(artist => ({ kind: 'artist' as const, artist })),
    ...matches.albums.slice(0, 3).map(track => ({ kind: 'album' as const, track })),
    ...matches.songs.slice(0, 4).map(track => ({ kind: 'song' as const, track })),
    { kind: 'all' },
  ] : []

  const closeSuggestions = () => { setShowSuggestions(false); setHighlighted(-1) }
  const changeText = (value: string) => { onSearchText(value); setHighlighted(-1); setShowSuggestions(true); setShowFilters(false) }
  const pick = (suggestion: Suggestion) => {
    closeSuggestions()
    searchRef.current?.blur()
    if (suggestion.kind === 'all') onSubmitSearch(text)
    else if (suggestion.kind === 'artist') onOpenArtist(suggestion.artist)
    else if (suggestion.kind === 'album') onOpenAlbum(suggestion.track)
    else onPlaySong(suggestion.track, matches?.songs ?? [])
  }
  const onSearchKey = (event: InputKeyEvent<HTMLInputElement>) => {
    // Return also confirms a word in some languages' keyboards; that is not a search yet.
    if (event.nativeEvent.isComposing || !text) return
    if (event.key === 'Enter') { event.preventDefault(); pick(suggestions[highlighted] ?? { kind: 'all' }) }
    else if (event.key === 'Tab') closeSuggestions()
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      if (!showSuggestions) { setShowSuggestions(true); return }
      if (suggestions.length < 2) return
      // One step past either end is the search box itself.
      const places = suggestions.length + 1
      setHighlighted((highlighted + 1 + (event.key === 'ArrowDown' ? 1 : places - 1)) % places - 1)
    }
  }
  const filterCount = activeFilters(filters).length

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || document.querySelector('.modal-backdrop')) return
      event.preventDefault()
      searchRef.current?.focus()
      searchRef.current?.select()
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  useDismiss(showFilters, '.search-box', byEscape => { setShowFilters(false); if (byEscape) filterButtonRef.current?.focus() })

  useDismiss(Boolean(matches), '.search-box', closeSuggestions)

  return (
    <header className="topbar">
      {/* Phones have no sidebar, so its logo and account button are here instead. */}
      <button type="button" className="topbar-logo" onClick={onGoHome} aria-label="Musync home" title="Musync home"><span className="brand-mark"><AudioLines size={20} strokeWidth={2.5}/></span></button>
      <div className="breadcrumbs"><strong>{title.toUpperCase()}</strong></div>
      <div className="topbar-actions">
        <div className="search-box"><Search size={17}/><input ref={searchRef} name="search" aria-label="Search your music" value={searchText} onChange={event => changeText(event.target.value)} onFocus={() => { setShowSuggestions(true); setShowFilters(false) }} onKeyDown={onSearchKey} placeholder="Search your music..." enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} role="combobox" aria-autocomplete="list" aria-expanded={suggestions.length > 1} aria-controls={suggestions.length > 1 ? 'search-suggestions' : undefined} aria-activedescendant={highlighted >= 0 ? suggestionId(highlighted) : undefined}/><kbd>{isMac ? '⌘ K' : 'Ctrl K'}</kbd>{searchText && <button className="clear-search" onClick={() => { onSearchText(''); searchRef.current?.focus() }} aria-label="Clear search" title="Clear search"><X size={14}/></button>}<button type="button" ref={filterButtonRef} className={`filter-button ${showFilters || filterCount ? 'selected' : ''}`} aria-label={filterCount ? `Filters, ${filterCount} in use` : 'Filters'} title="Filter songs" aria-expanded={showFilters} onClick={() => { closeSuggestions(); setShowFilters(open => !open) }}><SlidersHorizontal size={16}/>{filterCount > 0 && <span>{filterCount}</span>}</button>{showFilters && <FilterPanel filters={filters} onChange={onFilter} tracks={tracks} matchCount={matchCount} onClose={() => setShowFilters(false)}/>}{matches && <SearchSuggestions text={text} suggestions={suggestions} highlighted={highlighted} artistImages={artistImages} onPick={pick}/>}</div>
        {onConnectNas && <button className="secondary-button nas-button" onClick={onConnectNas} aria-label="Connect NAS" title="Connect NAS"><HardDrive size={15}/><span>Connect NAS</span></button>}
        {onChooseFolder && <button className="import-button folder-button" onClick={onChooseFolder} aria-label="Choose folder" title="Choose your music folder"><FolderOpen size={16}/><span>Choose folder</span></button>}
        {onImport && <button className="import-button" onClick={onImport} aria-label="Import music" title="Import music"><Upload size={16}/><span>Import music</span></button>}
        {accountName && <button type="button" className={`topbar-account ${isSettings ? 'active' : ''}`} aria-current={isSettings ? 'page' : undefined} onClick={onOpenSettings} aria-label="Open settings" title="Open settings"><span className="avatar">{accountName.slice(0, 1).toUpperCase()}</span></button>}
      </div>
    </header>
  )
}
