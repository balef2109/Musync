import { useState, type CSSProperties, type PointerEvent } from 'react'
import { formatTime } from '../lib/format'

/**
 * The thin line above the small player. Pointing at it (or touching it) makes it a seek bar: it thickens,
 * shows a handle and the time under the pointer, and a click or drag jumps there.
 */
export function MiniSeek({ progress, duration, onSeek }: { progress: number; duration: number; onSeek: (seconds: number) => void }) {
  const [hoverAt, setHoverAt] = useState<number | null>(null)
  const max = duration || 0
  const share = (value: number) => `${max ? Math.min(100, value / max * 100) : 0}%`
  const pointAt = (event: PointerEvent<HTMLInputElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    setHoverAt(Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)) * max)
  }
  return <div className="mini-progress" style={{ '--played': share(progress), '--hover': share(hoverAt ?? 0) } as CSSProperties}>
    <i/>
    <input type="range" className="mini-seek" min="0" max={max || 100} step="any" value={Math.min(progress, max || 100)} disabled={!max}
      aria-label="Song position" aria-valuetext={`${formatTime(progress)} of ${formatTime(max)}`}
      onChange={event => onSeek(Number(event.target.value))} onPointerMove={pointAt} onPointerDown={pointAt} onPointerLeave={() => setHoverAt(null)}/>
    {hoverAt !== null && max > 0 && <span className="mini-seek-time" aria-hidden="true">{formatTime(hoverAt)}</span>}
  </div>
}
