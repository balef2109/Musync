import { useState } from 'react'
import { AudioLines, EyeOff, FolderOpen, HardDrive, Music2, RefreshCw, Upload, type LucideIcon } from 'lucide-react'
import type { LibraryStatus } from '../types'

type WelcomeProps = {
  name?: string
  /** Null when the app runs without a Musync server. */
  status: LibraryStatus | null
  hiddenCount: number
  onUpload?: () => void
  onChooseFolder?: () => void
  onScan?: () => Promise<unknown>
  onConnectNas?: () => void
  onTrySamples?: () => void
  onOpenSettings?: () => void
}

const Choice = ({ icon: Icon, title, children, onClick }: { icon: LucideIcon; title: string; children: string; onClick: () => void }) =>
  <button type="button" onClick={onClick}><Icon size={20}/><span><strong>{title}</strong><small>{children}</small></span></button>

/** Home before there is any music: what to do first, or what Musync is busy with. */
export function Welcome({ name, status, hiddenCount, onUpload, onChooseFolder, onScan, onConnectNas, onTrySamples, onOpenSettings }: WelcomeProps) {
  const [checking, setChecking] = useState(false)
  const scanning = status?.scanning ?? false
  const problem = !scanning ? status?.error : null
  const allHidden = !scanning && hiddenCount > 0
  const canAdd = Boolean(onUpload || onChooseFolder || onConnectNas)
  const checkAgain = () => { setChecking(true); void onScan!().finally(() => setChecking(false)) }

  const heading = scanning ? 'Finding your music' : allHidden ? 'Your songs are hidden' : problem ? 'Musync can’t find your music' : name ? `Welcome, ${name}` : 'Welcome to Musync'
  const text = scanning ? 'Songs will show up here as they are found. You can leave this page open.'
    : allHidden ? `You have hidden ${hiddenCount === 1 ? 'the only song' : `all ${hiddenCount.toLocaleString()} songs`} in this library. You can bring them back in Settings.`
    : problem ? `${problem}${onScan ? '' : ' Ask the owner of this Musync to take a look.'}`
    : canAdd ? 'Your library is empty. Add some music and this page fills with your recent songs, moods and most played.'
    : 'There is no music here yet. Once the owner of this Musync adds some, it will show up on this page.'

  return <section className="welcome" aria-labelledby="welcome-title">
    <span className="welcome-mark"><AudioLines size={30} strokeWidth={2.3}/></span>
    <h1 id="welcome-title">{heading}</h1>
    <p>{text}</p>
    {scanning && <div className="welcome-progress" role="status"><progress aria-label="Songs checked" max={status!.total || 1} value={status!.total ? status!.checked : undefined}/><span>{status!.total ? `Checked ${status!.checked.toLocaleString()} of ${status!.total.toLocaleString()} songs` : 'Looking through your folders'}</span></div>}
    {allHidden && onOpenSettings && <button className="primary-button" onClick={onOpenSettings}><EyeOff size={16}/> Open Settings</button>}
    {!scanning && !allHidden && canAdd && <div className="welcome-choices">
      {onUpload && <Choice icon={Upload} title={status ? 'Upload songs' : 'Import songs'} onClick={onUpload}>Choose music files from this device.</Choice>}
      {onChooseFolder && <Choice icon={FolderOpen} title="Use a NAS folder" onClick={onChooseFolder}>Play music already on your NAS.</Choice>}
      {onConnectNas && <Choice icon={HardDrive} title="Connect a NAS" onClick={onConnectNas}>Play a library from another server.</Choice>}
      {onTrySamples && <Choice icon={Music2} title="Try sample songs" onClick={onTrySamples}>Add a few songs to look around.</Choice>}
    </div>}
    {!scanning && !allHidden && onScan && <button className="text-button welcome-scan" onClick={checkAgain} disabled={checking}><RefreshCw size={14}/> Already added music? Check again</button>}
  </section>
}
