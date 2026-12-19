import { Smartphone } from 'lucide-react'
import { downloadSummary, type DownloadStatus } from '../lib/downloads'

type DownloadsBarProps = { status: DownloadStatus | null; isAvailable: boolean; ids: string[]; onSwitch: (on: boolean) => void }

/** The switch at the top of Downloads. Each phone has its own. */
export function DownloadsBar({ status, isAvailable, ids, onSwitch }: DownloadsBarProps) {
  if (!isAvailable) return <p className="downloads-bar is-note"><Smartphone size={16}/> In the Musync Android app, these songs can be saved on the phone for listening without a connection.</p>
  return <div className="downloads-bar">
    <label className="downloads-switch">
      <input type="checkbox" role="switch" checked={Boolean(status?.on)} disabled={!status || status.offline} onChange={event => onSwitch(event.target.checked)}/>
      <span className="switch-track" aria-hidden="true"/>
      <span><strong>Save on this phone</strong><small>{downloadSummary(status, ids)}</small></span>
    </label>
  </div>
}
