import { useMemo, useState, type FormEvent } from 'react'
import { X } from 'lucide-react'
import { limitOptions, minPlaysOptions, notPlayedOptions, orderOptions, smartTracks, type Listening, type SmartRules } from '../lib/smart'
import type { Track } from '../types'
import { FilterGroups, Group, Pill } from './FilterPanel'

type SmartPlaylistModalProps = {
  /** Set when changing an existing playlist. */
  name?: string
  rules: SmartRules
  tracks: Track[]
  listening: Listening
  onClose: () => void
  onSave: (name: string, rules: SmartRules) => void
}

/** Make or change a playlist that fills itself. */
export function SmartPlaylistModal({ name: currentName, rules: currentRules, tracks, listening, onClose, onSave }: SmartPlaylistModalProps) {
  const [name, setName] = useState(currentName ?? '')
  const [rules, setRules] = useState(currentRules)
  const change = (changes: Partial<SmartRules>) => setRules(current => ({ ...current, ...changes }))
  const count = useMemo(() => smartTracks(tracks, rules, listening).length, [tracks, rules, listening])
  const save = (event: FormEvent) => { event.preventDefault(); if (name.trim()) onSave(name.trim(), rules) }

  return <div className="modal-backdrop" onClick={onClose}><form className="modal smart-modal" role="dialog" aria-modal="true" aria-labelledby="smart-title" onClick={event => event.stopPropagation()} onSubmit={save}>
    <div className="modal-heading"><h3 id="smart-title">{currentName === undefined ? 'New smart playlist' : 'Edit smart playlist'}</h3><button type="button" className="icon-button" onClick={onClose} aria-label="Close" title="Close"><X size={18}/></button></div>
    <div className="filter-groups">
      <div><label className="field-label" htmlFor="smart-name">Playlist name</label><input id="smart-name" name="smart-name" className="modal-input" autoFocus required maxLength={200} value={name} onChange={event => setName(event.target.value)} placeholder="Give your playlist a name"/></div>
      <FilterGroups filters={rules.filters} onChange={filters => change({ filters })} tracks={tracks}/>
      <div className="filter-group-row">
        <Group title="Not played in"><div className="filter-pills">{notPlayedOptions.map(option => <Pill key={option.days} on={rules.notPlayedDays === option.days} onClick={() => change({ notPlayedDays: rules.notPlayedDays === option.days ? 0 : option.days, neverPlayed: false })}>{option.name}</Pill>)}</div></Group>
        <Group title="Times played"><div className="filter-pills"><Pill on={rules.neverPlayed} onClick={() => change({ neverPlayed: !rules.neverPlayed, minPlays: 0, notPlayedDays: 0 })}>Never</Pill>{minPlaysOptions.map(plays => <Pill key={plays} on={rules.minPlays === plays} onClick={() => change({ minPlays: rules.minPlays === plays ? 0 : plays, neverPlayed: false })}>{plays}+</Pill>)}</div></Group>
      </div>
      <Group title="Order"><div className="filter-pills">{orderOptions.map(option => <Pill key={option.id} on={rules.order === option.id} onClick={() => change({ order: option.id })}>{option.name}</Pill>)}</div></Group>
      <Group title="How many songs"><div className="filter-pills"><Pill on={!rules.limit} onClick={() => change({ limit: 0 })}>All</Pill>{limitOptions.map(limit => <Pill key={limit} on={rules.limit === limit} onClick={() => change({ limit })}>{limit}</Pill>)}</div></Group>
    </div>
    <div className="filter-footer"><span aria-live="polite">{count.toLocaleString()} {count === 1 ? 'song fits' : 'songs fit'} now</span><button className="primary-button compact" disabled={!name.trim()}>{currentName === undefined ? 'Create playlist' : 'Save changes'}</button></div>
  </form></div>
}
