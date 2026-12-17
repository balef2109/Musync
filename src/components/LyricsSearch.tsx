import { useState } from 'react'
import { Check, Search } from 'lucide-react'
import { findLyrics, hasTimes, hideTimes } from '../lib/lyrics'
import type { Track } from '../types'

/** Looks lyrics up and shows them, without touching the song until they are chosen. */
export function LyricsSearch({ song, onUse }: { song: Pick<Track, 'title' | 'artist' | 'album' | 'duration'>; onUse: (lyrics: string) => void }) {
  const [found, setFound] = useState('')
  const [used, setUsed] = useState(false)
  const [searching, setSearching] = useState(false)
  const [message, setMessage] = useState('')

  const search = async () => {
    setSearching(true)
    setMessage('')
    setFound('')
    setUsed(false)
    try {
      const result = await findLyrics(song)
      if (!result) setMessage('No lyrics found. Check the title and artist on the Basics tab, then try again.')
      else if ('instrumental' in result) setMessage('LRCLIB lists this song as instrumental.')
      else setFound(result.lyrics)
    } catch {
      setMessage('The lyrics search did not work. Try again in a moment.')
    } finally { setSearching(false) }
  }

  return <div className="lyrics-search">
    <button type="button" className="secondary-button" disabled={searching || !song.title.trim()} onClick={() => void search()}><Search size={14}/> {searching ? 'Searching…' : 'Search lyrics'}</button>
    <p role="status">{used ? 'Added to the current lyrics. Save changes to keep them.' : message || (found ? hasTimes(found) ? 'Found. These follow the song as it plays.' : 'Found. These have no timing, so they will not follow the song.' : 'Sends the title, artist, album and length to LRCLIB, a free lyrics library.')}</p>
    {found && <>
      <div className="lyrics-found" tabIndex={0} aria-label="Found lyrics">{hideTimes(found)}</div>
      <button type="button" className="primary-button compact" disabled={used} onClick={() => { onUse(found); setUsed(true) }}><Check size={14}/> Use lyrics</button>
    </>}
  </div>
}
