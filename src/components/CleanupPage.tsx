import { useMemo, useState } from 'react'
import { Check, EyeOff, Pencil, Play, Search, Trash2 } from 'lucide-react'
import { bitrateOf, findDuplicates, findNameGroups, formatOf, groupKey, missingFrom, missingOptions, renameChanges, type MissingKind, type NameGroup } from '../lib/cleanup'
import { formatTime } from '../lib/format'
import { readStored, writeStored } from '../lib/storage'
import type { AudioTags } from '../lib/tags'
import type { Track } from '../types'
import { ConfirmModal } from './ConfirmModal'

type CleanupTab = 'duplicates' | 'missing' | 'names'
const tabs: { id: CleanupTab; name: string }[] = [{ id: 'duplicates', name: 'Duplicates' }, { id: 'missing', name: 'Missing details' }, { id: 'names', name: 'Names' }]
const GROUPS = 30
const ROWS = 100
const LOOKUPS = 50

type CleanupPageProps = {
  /** Only the songs this person may change. */
  tracks: Track[]
  canDelete: boolean
  /** Remembers what was marked as fine, separately for each person. */
  storageKey: string
  scanning: boolean
  scanStatus: string
  onPlay: (track: Track) => void
  onEdit: (id: string) => void
  onFindDetails: (ids: string[]) => void
  onMerge: (keep: Track, others: Track[], how: 'hide' | 'delete') => Promise<unknown>
  onRename: (edits: { tracks: Track[]; changes: AudioTags }[]) => Promise<unknown>
}

const songs = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'song' : 'songs'}`
const fileSize = (track: Track) => track.size ? `${(track.size / 1024 / 1024).toFixed(1)} MB` : ''

function KeepModal({ keep, others, canDelete, onClose, onConfirm }: { keep: Track; others: Track[]; canDelete: boolean; onClose: () => void; onConfirm: (how: 'hide' | 'delete') => void }) {
  const [how, setHow] = useState<'hide' | 'delete'>('hide')
  const rest = others.length === 1 ? 'the other copy' : `the other ${others.length} copies`
  const choices = [
    { id: 'hide' as const, name: `Hide ${rest} from my library`, text: 'The files stay on the NAS. You can restore them in Settings.' },
    ...(canDelete ? [{ id: 'delete' as const, name: `Delete ${rest} from the NAS`, text: 'This permanently erases the files for everyone. It skips the recycle bin and cannot be undone.' }] : []),
  ]
  return <ConfirmModal title="Keep this copy?" onClose={onClose} onConfirm={() => onConfirm(how)} action={how === 'hide' ? <><EyeOff size={15}/>Hide {rest}</> : <><Trash2 size={15}/>Delete {rest}</>}>
    <div className="delete-confirm-track"><img src={keep.cover} alt=""/><span><strong>{keep.title}</strong><small>{[keep.artist, keep.album, formatOf(keep)].filter(Boolean).join(' · ')}</small></span></div>
    <p className="delete-confirm-copy">Favorites, ratings, plays and playlist places from {rest} move to this one.</p>
    <fieldset className="removal-choices"><legend className="sr-only">What to do with {rest}</legend>{choices.map(choice => <label key={choice.id} className={how === choice.id ? 'selected' : ''}><input type="radio" name="keep-how" checked={how === choice.id} onChange={() => setHow(choice.id)}/><span><strong>{choice.name}</strong><small>{choice.text}</small></span></label>)}</fieldset>
  </ConfirmModal>
}

function NameCard({ group, tracks, onRename, onDismiss }: { group: NameGroup; tracks: Track[]; onRename: CleanupPageProps['onRename']; onDismiss: () => void }) {
  const [chosen, setChosen] = useState(group.names[0].name)
  const [working, setWorking] = useState(false)
  const name = chosen.trim()
  const edits = useMemo(() => name ? renameChanges(group, name, tracks) : [], [group, name, tracks])
  const count = edits.reduce((sum, edit) => sum + edit.tracks.length, 0)
  const save = () => { setWorking(true); void onRename(edits).finally(() => setWorking(false)) }
  return <li className="cleanup-card">
    <div className="cleanup-card-heading"><span><strong>{group.kind === 'artist' ? 'Artist' : group.kind === 'album' ? 'Album' : 'Genre'}</strong>{group.artist && <small>by {group.artist}</small>}</span><button className="text-button" onClick={onDismiss}>These are different</button></div>
    <div className="filter-pills" role="group" aria-label="Spellings in use">{group.names.map(item => <button type="button" key={item.name} className={`filter-pill ${name === item.name ? 'selected' : ''}`} aria-pressed={name === item.name} onClick={() => setChosen(item.name)}><span>{item.name}</span><small>{item.trackIds.length.toLocaleString()}</small></button>)}</div>
    <div className="import-folder"><input className="modal-input" name="chosen-name" aria-label="Name to use for all of them" maxLength={1000} value={chosen} onChange={event => setChosen(event.target.value)}/><button className="secondary-button" disabled={working || !count} onClick={save}><Check size={15}/> {count ? `Change ${songs(count)}` : 'Nothing to change'}</button></div>
  </li>
}

/** Finds duplicates, gaps and mixed-up names. Nothing changes until someone presses a button. */
export function CleanupPage({ tracks, canDelete, storageKey, scanning, scanStatus, onPlay, onEdit, onFindDetails, onMerge, onRename }: CleanupPageProps) {
  const [tab, setTab] = useState<CleanupTab>('duplicates')
  const [dismissed, setDismissed] = useState<string[]>(() => readStored(storageKey, []))
  const [kind, setKind] = useState<MissingKind>('artwork')
  const [shown, setShown] = useState(1)
  const [keeping, setKeeping] = useState<{ keep: Track; others: Track[] } | null>(null)
  const [working, setWorking] = useState(false)

  const duplicates = useMemo(() => { const fine = new Set(dismissed); return findDuplicates(tracks).filter(group => !fine.has(groupKey(group))) }, [tracks, dismissed])
  const missing = useMemo(() => tracks.map(track => ({ track, kinds: missingFrom(track) })).filter(item => item.kinds.length), [tracks])
  const nameKey = (group: NameGroup) => `${group.kind}:${group.artist ?? ''}:${group.names.map(item => item.name).sort().join('|')}`
  const names = useMemo(() => { const fine = new Set(dismissed); return findNameGroups(tracks).filter(group => !fine.has(nameKey(group))) }, [tracks, dismissed])
  const counts = { duplicates: duplicates.length, missing: missing.length, names: names.length }
  const lacking = missing.filter(item => item.kinds.includes(kind)).map(item => item.track)
  const dismiss = (key: string) => { const next = [...dismissed, key]; setDismissed(next); writeStored(storageKey, next) }
  const more = (count: number, perPage: number) => count > shown * perPage && <button className="text-button" onClick={() => setShown(shown + 1)}>Show more ({(count - shown * perPage).toLocaleString()} left)</button>
  const merge = (how: 'hide' | 'delete') => {
    const { keep, others } = keeping!
    setKeeping(null); setWorking(true)
    void onMerge(keep, others, how).finally(() => setWorking(false))
  }

  return <div className="cleanup-page">
    <section className="page-heading"><div><span className="section-kicker">TIDY UP</span><h1>Library cleanup</h1><p>Nothing is changed until you choose it.</p></div></section>
    <div className="search-tabs" role="tablist" aria-label="What to clean up">{tabs.map(item => <button key={item.id} role="tab" id={`cleanup-tab-${item.id}`} aria-controls="cleanup-panel" aria-selected={tab === item.id} onClick={() => { setTab(item.id); setShown(1) }}>{item.name}<span>{counts[item.id].toLocaleString()}</span></button>)}</div>
    <div id="cleanup-panel" role="tabpanel" aria-labelledby={`cleanup-tab-${tab}`}>
      {tab === 'duplicates' && <>
        <p className="cleanup-hint">{duplicates.length ? 'Songs with the same title, artist and length. The suggested copy has the best quality or, if they are equal, the most details.' : 'No duplicates found. Remixes and live versions are not counted as duplicates.'}</p>
        <ul className="cleanup-cards">{duplicates.slice(0, shown * GROUPS).map(group => <li className="cleanup-card" key={groupKey(group)}>
          <div className="cleanup-card-heading"><span><strong>{group[0].title}</strong><small>{group[0].artist}</small></span><button className="text-button" onClick={() => dismiss(groupKey(group))}>Not duplicates</button></div>
          <div className="cleanup-copies">{group.map((track, index) => <div className="cleanup-copy" key={track.id}>
            <button type="button" className="track-cover-wrap" onClick={() => onPlay(track)} aria-label={`Play this copy of ${track.title}`} title="Play this copy"><img src={track.cover} alt="" loading="lazy"/><span className="track-cover-play" aria-hidden="true"><Play size={15} fill="currentColor"/></span></button>
            <span className="cleanup-copy-text"><strong>{track.album}{index === 0 && <em>Suggested</em>}</strong><small>{[formatOf(track), bitrateOf(track) && `${bitrateOf(track)} kbps`, fileSize(track), formatTime(track.duration), track.year?.slice(0, 4)].filter(Boolean).join(' · ')}</small><small title={track.fileName}>{track.fileName}</small></span>
            <button className="secondary-button" disabled={working} onClick={() => setKeeping({ keep: track, others: group.filter(other => other.id !== track.id) })} aria-label={`Keep the copy from ${track.album}, ${track.fileName}`}>Keep this</button>
          </div>)}</div>
        </li>)}</ul>
        {more(duplicates.length, GROUPS)}
      </>}
      {tab === 'missing' && <>
        <div className="filter-pills cleanup-kinds" role="group" aria-label="Which detail is missing">{missingOptions.map(option => <button type="button" key={option.id} className={`filter-pill ${kind === option.id ? 'selected' : ''}`} aria-pressed={kind === option.id} onClick={() => { setKind(option.id); setShown(1) }}>{option.name} <small>{missing.filter(item => item.kinds.includes(option.id)).length.toLocaleString()}</small></button>)}</div>
        {lacking.length === 0 ? <p className="cleanup-hint">Every song has {kind === 'artwork' ? 'artwork' : kind === 'artist' || kind === 'album' ? `an ${kind}` : `a ${kind}`}.</p>
        : <div className="cleanup-tools">{kind === 'artwork' ? <p className="cleanup-hint">Open a song to find its album cover.</p> : <><button className="secondary-button" disabled={scanning} onClick={() => onFindDetails(lacking.slice(0, LOOKUPS).map(track => track.id))}><Search size={14}/> {scanning ? 'Looking…' : `Look up ${lacking.length > LOOKUPS ? `the first ${LOOKUPS}` : songs(lacking.length)}`}</button><p className="cleanup-hint" role="status">{scanStatus || 'Sends titles and artists to MusicBrainz, and only fills in what is empty.'}</p></>}</div>}
        <ul className="review-rows">{lacking.slice(0, shown * ROWS).map(track => <li key={track.id}>
          <span className="review-row"><img src={track.cover} alt="" loading="lazy"/><span><strong>{track.title}</strong><small>{track.artist} · {track.album}</small></span></span>
          <button className="secondary-button" onClick={() => onEdit(track.id)} aria-label={`Edit ${track.title}`}><Pencil size={13}/> Edit</button>
        </li>)}</ul>
        {more(lacking.length, ROWS)}
      </>}
      {tab === 'names' && <>
        <p className="cleanup-hint">{names.length ? 'The same artist, album or genre, written in different ways. Pick the spelling to use, or type your own.' : 'No mixed-up names found.'}</p>
        <ul className="cleanup-cards">{names.slice(0, shown * GROUPS).map(group => <NameCard key={nameKey(group)} group={group} tracks={tracks} onRename={onRename} onDismiss={() => dismiss(nameKey(group))}/>)}</ul>
        {more(names.length, GROUPS)}
      </>}
    </div>
    {keeping && <KeepModal {...keeping} canDelete={canDelete} onClose={() => setKeeping(null)} onConfirm={merge}/>}
  </div>
}
