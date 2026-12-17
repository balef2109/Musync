import { useState } from 'react'
import { ListFilter, X } from 'lucide-react'

/** Names a new playlist, or renames one when given its current name. */
export function PlaylistNameModal({ currentName, onClose, onSave, onMakeSmart }: { currentName?: string; /** Offers a playlist that fills itself instead. */ onMakeSmart?: () => void; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(currentName ?? '')
  const renaming = currentName !== undefined
  const save = () => { if (name.trim()) onSave(name.trim()) }
  return <div className="modal-backdrop" onClick={onClose}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="playlist-name-title" onClick={event => event.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">MAKE IT YOURS</span><h3 id="playlist-name-title">{renaming ? 'Rename playlist' : 'New playlist'}</h3></div><button className="icon-button" onClick={onClose} aria-label="Close" title="Close"><X size={18}/></button></div><label className="field-label" htmlFor="playlist-name">Playlist name</label><input id="playlist-name" className="modal-input" autoFocus maxLength={200} value={name} onChange={event => setName(event.target.value)} onKeyDown={event => event.key === 'Enter' && save()} placeholder="Give your playlist a name"/>{onMakeSmart && <button type="button" className="text-button is-accent make-smart" onClick={onMakeSmart}><ListFilter size={14}/> Make one that fills itself</button>}<div className="modal-actions"><button className="secondary-button" onClick={onClose}>Cancel</button><button className="primary-button compact" onClick={save} disabled={!name.trim()}>{renaming ? 'Save name' : 'Create playlist'}</button></div></div></div>
}
