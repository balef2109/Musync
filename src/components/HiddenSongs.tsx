import { useEffect, useState } from 'react'
import { ChevronDown, Eye, Search } from 'lucide-react'
import { api, errorMessage } from '../lib/server'
import type { Track } from '../types'

const ROWS = 50

/** Settings: the songs this person has hidden, to look through and bring back. */
export function HiddenSongs({ count, onRestore }: { count: number; /** Brings songs back; without IDs, all of them. */ onRestore: (trackIds?: string[]) => Promise<unknown> }) {
  const [isOpen, setIsOpen] = useState(false)
  const [songs, setSongs] = useState<Track[] | null>(null)
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [limit, setLimit] = useState(ROWS)
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    let closed = false
    api.hidden().then(found => { if (!closed) { setSongs(found); setError('') } }, reason => { if (!closed) setError(errorMessage(reason)) })
    return () => { closed = true }
  }, [isOpen, count])

  const restore = async (ids?: string[]) => {
    setWorking(true); setError('')
    try {
      await onRestore(ids)
      setSongs(current => ids ? current?.filter(song => !ids.includes(song.id)) ?? null : [])
      setSelected(current => ids ? current.filter(id => !ids.includes(id)) : [])
    } catch (reason) { setError(errorMessage(reason)) } finally { setWorking(false) }
  }

  const words = search.toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const found = (songs ?? []).filter(song => { const text = `${song.title} ${song.artist} ${song.album}`.toLocaleLowerCase(); return words.every(word => text.includes(word)) })
  const chosen = found.filter(song => selected.includes(song.id)).map(song => song.id)

  return <section className="hidden-songs"><h2>Hidden songs</h2>
    <p>{count ? `You have hidden ${count.toLocaleString()} ${count === 1 ? 'song' : 'songs'}. Only you are affected, and the music files are still in place.` : 'Songs you hide from your library are listed here, so you can bring them back.'}</p>
    {count > 0 && <div className="settings-actions">
      <button className="secondary-button" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}><ChevronDown size={14} className={isOpen ? 'flipped' : ''}/> {isOpen ? 'Close list' : 'Review'}</button>
      <button className="secondary-button" disabled={working} onClick={() => void restore()}><Eye size={14}/> Restore all</button>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {isOpen && count > 0 && songs && <>
      <div className="hidden-songs-tools">
        {songs.length > 8 && <label className="hidden-songs-search"><Search size={14}/><input className="modal-input" name="hidden-search" aria-label="Search hidden songs" placeholder="Search hidden songs" value={search} onChange={event => { setSearch(event.target.value); setLimit(ROWS) }}/></label>}
        {chosen.length > 0 && <button className="primary-button compact" disabled={working} onClick={() => void restore(chosen)}><Eye size={14}/> Restore {chosen.length} selected</button>}
      </div>
      <ul className="review-rows">{found.slice(0, limit).map(song => <li key={song.id}>
        <label className="review-row"><input type="checkbox" checked={selected.includes(song.id)} onChange={() => setSelected(current => current.includes(song.id) ? current.filter(id => id !== song.id) : [...current, song.id])}/><img src={song.cover} alt="" loading="lazy"/><span><strong>{song.title}</strong><small>{song.artist} · {song.album}</small></span></label>
        <button className="secondary-button" disabled={working} onClick={() => void restore([song.id])} aria-label={`Restore ${song.title}`}>Restore</button>
      </li>)}</ul>
      {found.length === 0 && <p>No hidden songs match.</p>}
      {found.length > limit && <button className="text-button" onClick={() => setLimit(limit + ROWS * 2)}>Show more ({(found.length - limit).toLocaleString()} left)</button>}
    </>}
  </section>
}
