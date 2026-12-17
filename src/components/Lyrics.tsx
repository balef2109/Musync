import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Search, X } from 'lucide-react'
import { currentLine, findLyrics, parseLyrics } from '../lib/lyrics'
import { errorMessage } from '../lib/server'
import type { Track } from '../types'

type LyricsProps = {
  track: Track
  progress: number
  onSeek: (seconds: number) => void
  /** Fetches lyrics that were left out of the song list. */
  loadLyrics?: (id: string) => Promise<string>
  onSave?: (track: Track, lyrics: string) => Promise<unknown>
}

export function Lyrics({ track, progress, onSeek, loadLyrics, onSave }: LyricsProps) {
  const [loaded, setLoaded] = useState<string | null>(null)
  const [found, setFound] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const touchedAtRef = useRef(0)
  const needsLoading = track.lyrics === undefined && Boolean(loadLyrics)

  useEffect(() => {
    if (!needsLoading || !loadLyrics) return
    let cancelled = false
    loadLyrics(track.id).then(lyrics => { if (!cancelled) setLoaded(lyrics) }, error => { if (!cancelled) { setLoaded(''); setMessage(errorMessage(error)) } })
    return () => { cancelled = true }
  }, [needsLoading, loadLyrics, track.id])

  const text = found || (track.lyrics ?? loaded ?? '')
  const lines = useMemo(() => text.trim() ? parseLyrics(text.trim()) : [], [text])
  const active = currentLine(lines, progress)

  useEffect(() => {
    const list = listRef.current
    const line = list?.children[active] as HTMLElement | undefined
    // Follow the song, but not while someone is reading elsewhere in the lyrics.
    if (!list || !line || Date.now() - touchedAtRef.current < 5000) return
    list.scrollTo({ top: line.offsetTop - list.clientHeight / 2 + line.clientHeight / 2, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [active])

  const search = async () => {
    setBusy(true)
    setMessage('')
    try {
      const result = await findLyrics(track)
      if (!result) setMessage('LRCLIB has no lyrics for this song.')
      else if ('instrumental' in result) setMessage('LRCLIB lists this song as instrumental.')
      else setFound(result.lyrics)
    } catch {
      setMessage('The lyrics search did not work. Try again in a moment.')
    } finally { setBusy(false) }
  }
  const save = async () => {
    setBusy(true)
    try { await onSave?.(track, found); setLoaded(found); setFound('') } finally { setBusy(false) }
  }
  const markTouched = () => { touchedAtRef.current = Date.now() }

  return <section className="lyrics-overlay" aria-label="Lyrics">
    {lines.length > 0 && <div className={`lyrics-lines ${lines[0].time !== null ? 'timed' : ''}`} ref={listRef} onWheel={markTouched} onTouchMove={markTouched} tabIndex={0}>
      {lines.map((line, index) => line.time === null ? <p key={index}>{line.text || ' '}</p> : <button type="button" key={index} className={index === active ? 'active' : ''} aria-current={index === active || undefined} onClick={() => { touchedAtRef.current = 0; onSeek(line.time!) }}>{line.text || '♪'}</button>)}
    </div>}
    {found ? <div className="lyrics-actions">{onSave && <button className="secondary-button" disabled={busy} onClick={() => void save()}><Check size={14}/> Save lyrics</button>}<button className="secondary-button" disabled={busy} onClick={() => setFound('')}><X size={14}/> Discard</button></div>
    : !lines.length && <div className="lyrics-empty">{needsLoading && loaded === null ? <p>Loading…</p> : <>
      <p role="status">{message || 'No lyrics yet.'}</p>
      <button className="secondary-button" disabled={busy} onClick={() => void search()}><Search size={14}/> {busy ? 'Searching…' : message ? 'Try again' : 'Find lyrics'}</button>
      {!message && <small>Sends the title, artist, album and length to LRCLIB, a free lyrics library.</small>}
    </>}</div>}
  </section>
}
