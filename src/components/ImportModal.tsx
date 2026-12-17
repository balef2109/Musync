import { useEffect, useState, type FormEvent } from 'react'
import { Check, Copy, FolderCog, Upload, X } from 'lucide-react'
import { api, errorMessage } from '../lib/server'
import type { MusicFolder } from '../types'

type ImportModalProps = { canUpload: boolean; /** Put the cursor in the folder box straight away. */ startAtFolder?: boolean; onUpload: () => void; onClose: () => void }

/** Add songs by uploading them, or by pointing Musync at another folder on the NAS. */
export function ImportModal({ canUpload, startAtFolder, onUpload, onClose }: ImportModalProps) {
  const [current, setCurrent] = useState<MusicFolder | null>(null)
  const [result, setResult] = useState<MusicFolder | null>(null)
  const [folder, setFolder] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [copied, setCopied] = useState(false)
  const shown = result ?? (current?.waiting ? current : null)

  useEffect(() => {
    let closed = false
    api.musicFolder().then(found => { if (!closed) { setCurrent(found); setFolder(typed => typed || found.folder || '') } }).catch(problem => { if (!closed) setError(errorMessage(problem)) })
    return () => { closed = true }
  }, [])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true); setError(''); setResult(null); setCopied(false)
    try {
      const saved = await api.setMusicFolder(folder)
      setResult(saved)
      if (saved.saved) setCurrent(saved)
      setFolder(saved.folder ?? folder)
    } catch (problem) { setError(errorMessage(problem)) } finally { setSaving(false) }
  }
  // Copying by script needs https, which a NAS at home rarely has. The line can always be selected by hand.
  const copy = () => navigator.clipboard.writeText(shown!.line!).then(() => setCopied(true)).catch(() => setError('Copying was blocked. Select the line and copy it.'))

  return <div className="modal-backdrop" onClick={onClose}><div className="modal import-modal" role="dialog" aria-modal="true" aria-labelledby="import-title" onClick={event => event.stopPropagation()}>
    <div className="modal-heading"><h3 id="import-title">Import music</h3><button className="icon-button" onClick={onClose} aria-label="Close" title="Close"><X size={18}/></button></div>
    <section><h4>Upload songs</h4>
      <p>{canUpload ? 'Copy songs from this device into your music folder.' : 'Uploading is off because Musync can only read your music folder. To allow it, remove “:ro” from the music line in compose.yaml.'}</p>
      {canUpload && <button type="button" className="secondary-button" onClick={onUpload}><Upload size={15}/> Choose files</button>}
    </section>
    <section><h4>Use a folder on your NAS</h4>
      <p>{current && !current.editable ? 'This copy of Musync has no compose.yaml it can edit. Enter the folder to get the line to paste in yourself.' : 'This changes the music folder in compose.yaml. Find the path in File Station: right-click the folder, choose Properties and copy Location.'}</p>
      <form onSubmit={save}><label className="field-label" htmlFor="music-folder">Music folder path</label><div className="import-folder"><input id="music-folder" autoFocus={startAtFolder} className="modal-input" value={folder} onChange={event => { setFolder(event.target.value); setResult(null) }} placeholder="/volume1/music" maxLength={1000} spellCheck={false} autoCapitalize="off" autoCorrect="off"/><button className="primary-button compact" disabled={saving || !current || !folder.trim() || (current.editable && folder.trim() === current.folder)}><FolderCog size={15}/> {current && !current.editable ? 'Get the line' : 'Save to YAML'}</button></div></form>
      {error && <p className="import-error" role="alert">{error}</p>}
      {shown?.line && <div className="import-result" role="status">
        <strong>{shown.editable ? 'Saved in compose.yaml. One step left.' : 'Paste this over the music line in compose.yaml'}</strong>
        <div className="import-line"><code>{shown.line}</code><button type="button" className="icon-button tiny" onClick={() => void copy()} aria-label="Copy line" title="Copy line">{copied ? <Check size={14}/> : <Copy size={14}/>}</button></div>
        <p>In Container Manager, open <b>Project → musync</b>, stop it, then choose <b>Action → Build</b>. Musync keeps using the old folder until then.</p>
        <p>Check the path first. If the folder does not exist, Musync will not start, and you would need to correct the line in Container Manager.</p>
      </div>}
    </section>
  </div></div>
}
