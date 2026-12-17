import { useEffect, useRef, type ReactNode } from 'react'
import { Play, Search } from 'lucide-react'
import { suggestionId, type Suggestion } from '../lib/search'
import type { ArtistImage } from '../types'

type SearchSuggestionsProps = {
  text: string
  suggestions: Suggestion[]
  /** The row picked out with the arrow keys, or -1. */
  highlighted: number
  artistImages: Record<string, ArtistImage>
  onPick: (suggestion: Suggestion) => void
}

const headings = { artist: 'Artists', album: 'Albums', song: 'Songs', all: '' }

export function SearchSuggestions({ text, suggestions, highlighted, artistImages, onPick }: SearchSuggestionsProps) {
  useEffect(() => { if (highlighted >= 0) document.getElementById(suggestionId(highlighted))?.scrollIntoView({ block: 'nearest' }) }, [highlighted])

  // An on-screen keyboard covers the page without resizing it, so keep the list above it.
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const screen = window.visualViewport
    if (!screen) return
    const fit = () => {
      const list = listRef.current
      if (list) list.style.setProperty('--room', `${Math.max(160, screen.offsetTop + screen.height - list.getBoundingClientRect().top - 10)}px`)
    }
    fit()
    screen.addEventListener('resize', fit)
    screen.addEventListener('scroll', fit)
    return () => { screen.removeEventListener('resize', fit); screen.removeEventListener('scroll', fit) }
  }, [])

  const describe = (suggestion: Suggestion): { picture: ReactNode; name: string; detail?: string } => {
    if (suggestion.kind === 'all') return { picture: <Search size={17}/>, name: `See all results for “${text}”` }
    if (suggestion.kind === 'artist') return { picture: artistImages[suggestion.artist] ? <img src={artistImages[suggestion.artist].url} alt=""/> : suggestion.artist.slice(0, 1).toUpperCase(), name: suggestion.artist, detail: 'Artist' }
    const { track } = suggestion
    return { picture: <img src={track.cover} alt=""/>, name: suggestion.kind === 'album' ? track.album : track.title, detail: track.artist }
  }

  return <div ref={listRef} className="search-suggestions">
    {suggestions.length === 1 && <p className="search-none">Nothing in your library matches “{text}”.</p>}
    {suggestions.length > 1 && <div id="search-suggestions" role="listbox" aria-label="Search suggestions">
      {suggestions.map((suggestion, index) => {
        const { picture, name, detail } = describe(suggestion)
        const startsGroup = suggestion.kind !== suggestions[index - 1]?.kind
        return <div key={`${suggestion.kind} ${suggestion.kind === 'artist' ? suggestion.artist : suggestion.kind === 'all' ? '' : suggestion.track.id}`} role="presentation" className={suggestion.kind === 'all' ? 'search-all' : undefined}>
          {startsGroup && headings[suggestion.kind] && <div className="search-group" role="presentation">{headings[suggestion.kind]}</div>}
          {/* Keeping focus in the search box lets the arrow keys carry on working. */}
          <div id={suggestionId(index)} role="option" aria-selected={index === highlighted} className={`search-option is-${suggestion.kind}`} onMouseDown={event => event.preventDefault()} onClick={() => onPick(suggestion)}>
            <span className="search-picture">{picture}</span>
            <span className="search-text"><strong>{name}</strong>{detail && <small>{detail}</small>}</span>
            {suggestion.kind === 'song' && <Play className="search-play" size={15} fill="currentColor"/>}
          </div>
        </div>
      })}
    </div>}
  </div>
}
