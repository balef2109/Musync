import { useEffect, useState, type FormEvent } from 'react'
import { LogOut, RefreshCw, Server, WandSparkles } from 'lucide-react'
import { ConnectPhone } from './ConnectPhone'
import { CopyLine } from './CopyLine'
import { HiddenSongs } from './HiddenSongs'
import { MyFolderSettings } from './MyMusicFolder'
import { PeopleSettings } from './PeopleSettings'
import { isPhoneApp, PHONE_APP_SERVER } from '../lib/phone'
import { api, errorMessage } from '../lib/server'
import type { LibraryStatus, ServerUser } from '../types'

type SettingsPageProps = {
  /** Only in the Android app. */
  downloads?: { mobileData: boolean; onChange: (on: boolean) => void }
  user: ServerUser
  status: LibraryStatus | null
  hiddenCount: number
  onScan: () => Promise<unknown>
  onChangeSettings: (settings: { writeTags?: boolean; findGenres?: boolean }) => Promise<unknown>
  onRestoreHidden: (trackIds?: string[]) => Promise<unknown>
  onOpenCleanup: () => void
  onChooseFolder: () => void
  onFolderUnlinked: (user: ServerUser) => void
  onSignOut: () => void
  /** Shows a message that stays in view however far the page is scrolled. */
  onMessage: (message: string) => void
}

/** The owner has nobody to ask for a reset code, so they keep a key instead. */
function RecoveryKeySettings() {
  const [createdAt, setCreatedAt] = useState<number | null | undefined>()
  const [password, setPassword] = useState('')
  const [recoveryKey, setRecoveryKey] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { api.recoveryKeyStatus().then(status => setCreatedAt(status.createdAt)).catch(reason => setError(errorMessage(reason))) }, [])
  const create = (event: FormEvent) => {
    event.preventDefault()
    setError('')
    api.newRecoveryKey(password).then(result => { setRecoveryKey(result.recoveryKey); setCreatedAt(Date.now()); setPassword('') }, reason => setError(errorMessage(reason)))
  }
  return <section className="recovery-key"><h2>Recovery key</h2>
    <p>{createdAt ? `Made on ${new Date(createdAt).toLocaleDateString()}. It lets you choose a new password if you forget yours. Making a new one replaces it.` : 'You don’t have a recovery key yet. It lets you choose a new password if you forget yours, so make one now and keep it somewhere safe.'}</p>
    {recoveryKey ? <><CopyLine text={recoveryKey} label="Copy recovery key"/><p>Save it in a password manager or on paper. Musync cannot show it again.</p></>
    : <form className="settings-form is-short" onSubmit={create}>
      <input className="modal-input" name="recovery-password" aria-label="Current password, to make a recovery key" placeholder="Current password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)}/>
      <button className="secondary-button">{createdAt ? 'Make a new key' : 'Make recovery key'}</button>
    </form>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>
}

export function SettingsPage({ downloads, user, status, hiddenCount, onScan, onChangeSettings, onRestoreHidden, onOpenCleanup, onChooseFolder, onFolderUnlinked, onSignOut, onMessage }: SettingsPageProps) {
  const [passwords, setPasswords] = useState({ current: '', next: '' })

  const run = async (action: () => Promise<unknown>, success = '') => {
    onMessage('')
    try { await action(); onMessage(success) } catch (error) { onMessage(errorMessage(error)) }
  }
  const changePassword = (event: FormEvent) => {
    event.preventDefault()
    void run(async () => { await api.changePassword(passwords.current, passwords.next); setPasswords({ current: '', next: '' }) }, 'Password changed. Other devices were signed out.')
  }

  return <div className="settings-page">
    <header><span className="section-kicker">SIGNED IN AS {user.username.toUpperCase()}</span><h1>Settings</h1></header>

    {isPhoneApp && <section><h2>This app</h2>
      <p>Add an address for listening away from home, or connect to another server.</p>
      <div className="settings-actions"><a className="secondary-button" href={PHONE_APP_SERVER}><Server size={14}/> Server settings</a></div>
      {downloads && <label className="settings-toggle"><input type="checkbox" checked={downloads.mobileData} onChange={event => downloads.onChange(event.target.checked)}/><span><strong>Save downloads on mobile data</strong><small>When this is off, songs in Downloads are only saved on Wi-Fi.</small></span></label>}
    </section>}

    <section><h2>Library</h2>
      <p>{!status ? 'Checking…' : status.scanning ? `Scanning: ${status.checked.toLocaleString()} of ${status.total.toLocaleString()} files checked` : `${status.songs.toLocaleString()} songs${status.finishedAt ? ` · last scanned ${new Date(status.finishedAt).toLocaleString()}` : ''}`}</p>
      {status?.error && <p className="form-error">{status.error}</p>}
      {!status?.scanning && Boolean(status?.unreadable) && <p>{status!.unreadable.toLocaleString()} {status!.unreadable === 1 ? 'item' : 'items'} could not be read. The server log lists them.</p>}
      <div className="settings-actions">
        {status?.manages && <button className="secondary-button" disabled={status.scanning} onClick={() => void run(onScan)}><RefreshCw size={14} className={status.scanning ? 'spin' : ''}/> Scan for new music</button>}
        {status?.manages && <button className="secondary-button" onClick={onOpenCleanup}><WandSparkles size={14}/> Clean up library</button>}
      </div>
      {status?.manages && <label className={`settings-toggle ${status.writable || status.writeTags ? '' : 'disabled'}`}><input type="checkbox" checked={status.writeTags} disabled={!status.writable && !status.writeTags} onChange={event => void run(() => onChangeSettings({ writeTags: event.target.checked }))}/><span><strong>Also write my edits into the music files</strong><small>{status.writable ? 'Changes your original MP3 files, so keep a backup. Edits to other formats stay in Musync. Edits made before turning this on are not written.' : 'Musync can only read your music folder, so edits stay in Musync and your files are not touched. The install guide explains how to allow changes.'}</small></span></label>}
    </section>

    {!user.isAdmin && <MyFolderSettings user={user} onChoose={onChooseFolder} onUnlinked={onFolderUnlinked} onMessage={onMessage}/>}

    <HiddenSongs count={hiddenCount} onRestore={onRestoreHidden}/>

    {user.isAdmin && status && <section><h2>Automatic details</h2>
      <p>{status.tagging.measuring ? `Listening for speed, key and energy: ${status.tagging.measuring.toLocaleString()} ${status.tagging.measuring === 1 ? 'song' : 'songs'} left` : 'Speed, key and energy are worked out on this server for MP3, FLAC and WAV songs.'}</p>
      {status.tagging.findingGenres > 0 && <p>Finding genres: {status.tagging.findingGenres.toLocaleString()} {status.tagging.findingGenres === 1 ? 'song' : 'songs'} left</p>}
      {status.tagging.problem && <p className="form-error">{status.tagging.problem}</p>}
      <label className="settings-toggle"><input type="checkbox" checked={status.findGenres} onChange={event => void run(() => onChangeSettings({ findGenres: event.target.checked }))}/><span><strong>Find missing genres online</strong><small>Sends the title and artist of songs without a genre to MusicBrainz, a free music database, including songs in other people’s own folders. It only fills gaps; your own tags and edits are kept, and your music files are not changed.</small></span></label>
    </section>}

    {user.isAdmin && <PeopleSettings onMessage={onMessage}/>}

    <section><h2>Password</h2>
      <form className="settings-form" onSubmit={changePassword}>
        <input className="modal-input" name="current-password" aria-label="Current password" placeholder="Current password" type="password" autoComplete="current-password" required value={passwords.current} onChange={event => setPasswords(current => ({ ...current, current: event.target.value }))}/>
        <input className="modal-input" name="next-password" aria-label="New password" placeholder="New password (8 or more)" type="password" autoComplete="new-password" required minLength={8} value={passwords.next} onChange={event => setPasswords(current => ({ ...current, next: event.target.value }))}/>
        <button className="secondary-button">Change</button>
      </form>
    </section>

    {user.isAdmin && <RecoveryKeySettings/>}

    {!isPhoneApp && <ConnectPhone/>}

    <section><button className="secondary-button" onClick={onSignOut}><LogOut size={14}/> Sign out</button></section>
  </div>
}
