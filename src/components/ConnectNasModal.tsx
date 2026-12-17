import { HardDrive, LoaderCircle, X } from 'lucide-react'

type ConnectNasModalProps = {
  apiUrl: string
  token: string
  manifestUrl: string
  status: string
  connecting: boolean
  onApiUrlChange: (value: string) => void
  onTokenChange: (value: string) => void
  onManifestUrlChange: (value: string) => void
  onClose: () => void
  onConnect: () => void
}

export function ConnectNasModal({ apiUrl, token, manifestUrl, status, connecting, onApiUrlChange, onTokenChange, onManifestUrlChange, onClose, onConnect }: ConnectNasModalProps) {
  return <div className="modal-backdrop" onClick={() => onClose()}><div className="modal nas-modal" onClick={event => event.stopPropagation()}><div className="modal-heading"><div><span className="section-kicker">YOUR PRIVATE CLOUD</span><h3>Connect your Synology</h3></div><button className="icon-button" onClick={() => onClose()}><X size={18}/></button></div><p className="modal-description">Connect a custom library API to sync, upload, and delete songs. Set its base URL, then Musync uses GET /library.json, POST /tracks, and DELETE /tracks/:id.</p><label className="field-label" htmlFor="nas-api-url">Custom NAS API base URL</label><input id="nas-api-url" className="modal-input" value={apiUrl} onChange={event => onApiUrlChange(event.target.value)} placeholder="https://nas.example.com/api"/><label className="field-label nas-token-label" htmlFor="nas-api-token">Bearer token (optional)</label><input id="nas-api-token" className="modal-input" type="password" autoComplete="off" value={token} onChange={event => onTokenChange(event.target.value)} placeholder="Token is kept only for this session"/><label className="field-label nas-manifest-label" htmlFor="manifest-url">Read-only manifest URL (optional)</label><input id="manifest-url" className="modal-input" value={manifestUrl} onChange={event => onManifestUrlChange(event.target.value)} onKeyDown={event => event.key === 'Enter' && onConnect()} placeholder="https://nas.example.com/music/library.json"/><div className="manifest-help"><strong>Endpoint contract</strong><code>GET /library.json · POST /tracks (multipart file + tags) · DELETE /tracks/:id</code><span>POST /tracks should return JSON with an id and playable url. Allow this app in the API CORS settings. {status}</span></div><div className="modal-actions"><button className="secondary-button" onClick={() => onClose()}>Cancel</button><button className="primary-button compact" onClick={() => onConnect()} disabled={(!apiUrl.trim() && !manifestUrl.trim()) || connecting}>{connecting ? <LoaderCircle size={15} className="spin"/> : <HardDrive size={15}/>} {connecting ? 'Connecting…' : 'Connect library'}</button></div></div></div>
}
