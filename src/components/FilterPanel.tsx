import { useId, useMemo, useState, type ReactNode } from 'react'
import { Heart, ListFilter, Star, X } from 'lucide-react'
import { activeFilters, addedOptions, filterOptions, noFilters, speedOptions, type SongFilters } from '../lib/filters'
import { moodOptions } from '../lib/moods'
import type { Track } from '../types'

type FilterProps = { filters: SongFilters; onChange: (filters: SongFilters) => void }

const toggled = <T,>(items: T[], item: T) => items.includes(item) ? items.filter(other => other !== item) : [...items, item]

export function Group({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const id = useId()
  return <div className="filter-group" role="group" aria-labelledby={id}><div className="filter-group-title"><span id={id}>{title}</span>{note && <small>{note}</small>}</div>{children}</div>
}
export function Pill({ on, title, onClick, children }: { on: boolean; title?: string; onClick: () => void; children: ReactNode }) {
  return <button type="button" className={`filter-pill ${on ? 'selected' : ''}`} aria-pressed={on} title={title} onClick={onClick}>{children}</button>
}

/** Every kind of filter, for the search filters and for smart playlists. */
export function FilterGroups({ filters, onChange, tracks }: FilterProps & { tracks: Track[] }) {
  const { genres, decades } = useMemo(() => filterOptions(tracks), [tracks])
  const [hoveredStars, setHoveredStars] = useState(0)
  const change = (changes: Partial<SongFilters>) => onChange({ ...filters, ...changes })
  const litStars = hoveredStars || filters.stars

  return <>
      <Group title="Stars" note={filters.unrated ? 'Songs you have not rated' : filters.stars === 5 ? '5 stars' : filters.stars ? `${filters.stars} or more` : 'Any'}>
        <div className="filter-stars" onMouseLeave={() => setHoveredStars(0)}>
          {[1, 2, 3, 4, 5].map(stars => <button type="button" key={stars} className={stars <= litStars ? 'filled' : ''} aria-pressed={filters.stars === stars} aria-label={stars === 5 ? '5 stars' : `${stars} ${stars === 1 ? 'star' : 'stars'} or more`} title={stars === 5 ? '5 stars' : `${stars} ${stars === 1 ? 'star' : 'stars'} or more`} onMouseEnter={() => setHoveredStars(stars)} onClick={() => { setHoveredStars(0); change({ stars: filters.stars === stars ? 0 : stars, unrated: false }) }}><Star size={22} fill={stars <= litStars ? 'currentColor' : 'none'}/></button>)}
          <Pill on={filters.unrated} onClick={() => change({ unrated: !filters.unrated, stars: 0 })}>Not rated</Pill>
          <Pill on={filters.favorites} onClick={() => change({ favorites: !filters.favorites })}><Heart size={13} fill={filters.favorites ? 'currentColor' : 'none'}/> Favorites</Pill>
        </div>
      </Group>
      {genres.length > 0 && <Group title="Genre"><div className="filter-pills filter-genres">{genres.map(({ name, count }) => <Pill key={name} on={filters.genres.includes(name)} onClick={() => change({ genres: toggled(filters.genres, name) })}>{name} <small>{count.toLocaleString()}</small></Pill>)}</div></Group>}
      <Group title="Release year">
        <div className="filter-years"><input className="modal-input" inputMode="numeric" maxLength={4} placeholder="From" aria-label="Released from year" value={filters.yearFrom} onChange={event => change({ yearFrom: event.target.value.replace(/\D/g, '') })}/><span>to</span><input className="modal-input" inputMode="numeric" maxLength={4} placeholder="To" aria-label="Released up to year" value={filters.yearTo} onChange={event => change({ yearTo: event.target.value.replace(/\D/g, '') })}/></div>
        {decades.length > 0 && <div className="filter-pills">{decades.map(decade => { const on = filters.yearFrom === String(decade) && filters.yearTo === String(decade + 9); return <Pill key={decade} on={on} onClick={() => change(on ? { yearFrom: '', yearTo: '' } : { yearFrom: String(decade), yearTo: String(decade + 9) })}>{decade}s</Pill> })}</div>}
      </Group>
      <Group title="Mood"><div className="filter-pills">{moodOptions.map(mood => <Pill key={mood.id} title={mood.description} on={filters.moods.includes(mood.id)} onClick={() => change({ moods: toggled(filters.moods, mood.id) })}>{mood.name}</Pill>)}</div></Group>
      <div className="filter-group-row"><Group title="Speed"><div className="filter-pills">{speedOptions.map(speed => <Pill key={speed.id} title={speed.hint} on={filters.speeds.includes(speed.id)} onClick={() => change({ speeds: toggled(filters.speeds, speed.id) })}>{speed.name}</Pill>)}</div></Group>
      <Group title="Added"><div className="filter-pills">{addedOptions.map(option => <Pill key={option.days} on={filters.addedDays === option.days} onClick={() => change({ addedDays: filters.addedDays === option.days ? 0 : option.days })}>{option.name}</Pill>)}</div></Group></div>
  </>
}

export function FilterPanel({ filters, onChange, tracks, matchCount, onClose }: FilterProps & { tracks: Track[]; matchCount: number; onClose: () => void }) {
  return <div className="filter-panel" role="dialog" aria-label="Filter songs">
    <div className="filter-groups"><FilterGroups filters={filters} onChange={onChange} tracks={tracks}/></div>
    <div className="filter-footer"><button type="button" className="text-button" disabled={!activeFilters(filters).length} onClick={() => onChange(noFilters)}>Clear all</button><button type="button" className="primary-button compact" onClick={onClose}><span aria-live="polite">Show {matchCount.toLocaleString()} {matchCount === 1 ? 'song' : 'songs'}</span></button></div>
  </div>
}

/** The filters in use, each with a button to remove it. */
export function FilterChips({ filters, onChange, onSaveAsPlaylist }: FilterProps & { onSaveAsPlaylist?: () => void }) {
  const active = activeFilters(filters)
  if (!active.length) return null
  return <div className="filter-chips" aria-label="Filters in use">{active.map(({ label, without }) => <button type="button" key={label} className="filter-pill selected" onClick={() => onChange(without)} aria-label={`Remove filter: ${label}`} title="Remove this filter"><span>{label}</span><X size={13}/></button>)}<button type="button" className="text-button" onClick={() => onChange(noFilters)}>Clear all</button>{onSaveAsPlaylist && <button type="button" className="text-button is-accent" onClick={onSaveAsPlaylist}><ListFilter size={14}/> Save as smart playlist</button>}</div>
}
