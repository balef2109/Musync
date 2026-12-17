import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ChevronLeft, Folder, FolderOpen, FolderPlus, X } from 'lucide-react'
import { api, errorMessage } from '../lib/server'
import type { PeopleFolders, ServerUser } from '../types'

/** The linked folder as its owner knows it, without the profile's name in front. */
const pathInProfile = (user: ServerUser) => user.folder?.split(/[\\/]/).slice(1).join('/') ?? ''

/** Someone picks the music folder in their own NAS profile. They never see anyone else's. */
export function MyFolderModal({ user, isFirstTime, onClose, onLinked }: { user: ServerUser; /** Offered straight after signing in. */ isFirstTime?: boolean; onClose: () => void; onLinked: (user: ServerUser) => void }) {
  const [place, setPlace] = useState<PeopleFolders | null>(null)
  const [newFolder, setNewFolder] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const current = pathInProfile(user)

  const browse = useCallback((folder: string) => api.myFolders(folder).then(found => { setPlace(found); setError('') }), [])
  useEffect(() => {
    // A folder that has since been renamed or removed should not stop the list from opening.
    browse(current).catch(() => browse('')).catch(reason => setError(errorMessage(reason)))
  }, [browse, current])
  const open = (folder: string) => { browse(folder).catch(reason => setError(errorMessage(reason))) }
  const link = async (folder: string, create = false) => {
    setWorking(true); setError('')
    try { onLinked(await api.linkMyFolder(folder, create)) } catch (reason) { setError(errorMessage(reason)); setWorking(false) }
  }
  const inside = (name: string) => place?.path ? `${place.path}/${name}` : name
  const createFolder = (event: FormEvent) => { event.preventDefault(); void link(inside(newFolder.trim()), true) }
  const name = place?.path.split('/').at(-1) || user.profile

  return <div className="modal-backdrop" onClick={onClose}><div className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="my-folder-title" onClick={event => event.stopPropagation()}>
    <div className="modal-heading"><h3 id="my-folder-title">{isFirstTime ? 'Add your own music' : 'Choose your music folder'}</h3><button className="icon-button" onClick={onClose} aria-label="Close" title="Close"><X size={18}/></button></div>
    <p className="modal-description">Open the folder in your NAS profile that holds your music. Only you will see these songs in Musync, and you can import, edit and delete them.</p>
    {place && !place.available && <p>The NAS profiles are not connected right now. Ask the owner of this Musync to check.</p>}
    {place?.available && <>
      <div className="folder-place">{place.path && <button type="button" className="icon-button tiny" onClick={() => open(place.path.split('/').slice(0, -1).join('/'))} aria-label="Back to the folder above" title="Back"><ChevronLeft size={16}/></button>}<FolderOpen size={15}/><strong>{[user.profile, place.path].filter(Boolean).join('/')}</strong></div>
      <ul className="folder-list">{place.folders.map(folder => <li key={folder}><button type="button" onClick={() => open(inside(folder))}><Folder size={15}/> {folder}</button></li>)}</ul>
      {place.folders.length === 0 && <p className="folder-empty">There are no folders inside this one.</p>}
      <form className="import-folder" onSubmit={createFolder}><input className="modal-input" name="new-folder" aria-label="New folder name" placeholder="Or name a new folder" required maxLength={100} value={newFolder} onChange={event => setNewFolder(event.target.value)}/><button className="secondary-button" disabled={working || !newFolder.trim()}><FolderPlus size={15}/> Create and use</button></form>
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions"><button className="secondary-button" onClick={onClose}>{isFirstTime ? 'Not now' : 'Cancel'}</button>{place?.available && <button className="primary-button compact" disabled={working} onClick={() => void link(place.path)}>{working ? 'One moment…' : `Use “${name}”`}</button>}</div>
  </div></div>
}

/** Settings, for everyone but the owner: their own music folder. */
export function MyFolderSettings({ user, onChoose, onUnlinked, onMessage }: { user: ServerUser; onChoose: () => void; onUnlinked: (user: ServerUser) => void; onMessage: (message: string) => void }) {
  const unlink = () => {
    if (!window.confirm('Stop using this folder? Your music files stay on the NAS, and your ratings and edits come back if you link it again.')) return
    api.unlinkMyFolder().then(onUnlinked, reason => onMessage(errorMessage(reason)))
  }
  return <section><h2>Your music folder</h2>
    <p>{user.folder !== null ? <>Musync uses <b>{user.folder}</b> in your NAS profile. Only you see these songs.</> : user.profile !== null ? 'Use the music in your own NAS profile. Only you will see those songs.' : 'To add your own music, ask the owner of this Musync to connect your NAS profile under Settings → People.'}</p>
    {user.profile !== null && <div className="settings-actions"><button className="secondary-button" onClick={onChoose}><FolderOpen size={14}/> {user.folder === null ? 'Choose folder' : 'Change folder'}</button>{user.folder !== null && <button className="secondary-button" onClick={unlink}>Stop using it</button>}</div>}
  </section>
}
