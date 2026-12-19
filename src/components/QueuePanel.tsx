import { useState } from 'react'
import { ChevronDown, ChevronUp, GripVertical, X } from 'lucide-react'
import { useDismiss } from '../hooks/useDismiss'
import type { Player } from '../hooks/usePlayback'
import type { Track } from '../types'

export function QueuePanel({ player, tracks, onRemove, onClose }: { player: Player; tracks: Track[]; onRemove: (ids: string[]) => void; onClose: () => void }) {
  const { currentTrack } = player
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [targetId, setTargetId] = useState<string | null>(null)
  useDismiss(true, '.queue-panel, .queue-toggle, .toasts', onClose)
  const byId = new Map(tracks.map(track => [track.id, track]))
  const queued = player.queue.map(id => byId.get(id)).filter((track): track is Track => Boolean(track))
  // Dropping on a song takes its place: after it when moving down, before it when moving up.
  const move = (sourceId: string, index: number) => player.moveQueued(sourceId, queued[index].id, queued.findIndex(track => track.id === sourceId) < index)
  const endDrag = () => { setDraggedId(null); setTargetId(null) }

  return <div className="queue-panel">
    <div className="queue-header"><div><span className="section-kicker">UP NEXT</span><h3>Playback queue</h3></div><div className="queue-header-actions">{queued.length > 0 && <button className="text-button" onClick={() => onRemove(player.queue)}>Clear</button>}<button className="icon-button" onClick={onClose} aria-label="Close queue" title="Close queue"><X size={18}/></button></div></div>
    {currentTrack && <div className="queue-current"><img src={currentTrack.cover} alt=""/><div><strong>{currentTrack.title}</strong><span>{currentTrack.artist}</span></div><span className="playing-bars"><i/><i/><i/></span></div>}
    {queued.map((track, index) => <div key={track.id} className={`queue-row ${draggedId === track.id ? 'is-dragging' : ''} ${targetId === track.id && draggedId !== track.id ? 'is-drop-target' : ''}`} draggable
      onDragStart={event => { setDraggedId(track.id); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', track.id) }}
      onDragOver={event => { if (!draggedId) return; event.preventDefault(); setTargetId(track.id) }}
      onDrop={event => { event.preventDefault(); if (draggedId && draggedId !== track.id) move(draggedId, index); endDrag() }}
      onDragEnd={endDrag}>
      <GripVertical className="queue-grip" size={14} aria-hidden="true"/>
      <button className="queue-play" onClick={() => player.playQueued(track)} aria-label={`Play ${track.title}`}><img src={track.cover} alt=""/><span><strong>{track.title}</strong><small>{track.artist}</small></span></button>
      <button className="icon-button tiny" disabled={index === 0} onClick={() => move(track.id, index - 1)} aria-label={`Move ${track.title} up`} title={`Move ${track.title} up`}><ChevronUp size={14}/></button>
      <button className="icon-button tiny" disabled={index === queued.length - 1} onClick={() => move(track.id, index + 1)} aria-label={`Move ${track.title} down`} title={`Move ${track.title} down`}><ChevronDown size={14}/></button>
      <button className="icon-button tiny" onClick={() => onRemove([track.id])} aria-label={`Remove ${track.title} from the queue`} title={`Remove ${track.title} from the queue`}><X size={14}/></button>
    </div>)}
    {queued.length === 0 && <p className="queue-empty">Your queue is empty. Add a song from its menu.</p>}
  </div>
}
