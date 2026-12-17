import { useState, type FormEvent } from 'react'
import { AudioLines } from 'lucide-react'
import { isPhoneApp, PHONE_APP_SERVER } from '../lib/phone'
import { api, errorMessage } from '../lib/server'
import type { ServerUser, SignedIn } from '../types'
import { CopyLine } from './CopyLine'

/** Opened from a phone code. It asks first, so a stray scan or link preview does not use the code up. */
export function ConnectScreen({ code, onSignedIn, onCancel }: { code: string; onSignedIn: (user: ServerUser) => void; onCancel: () => void }) {
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const connect = () => {
    setWorking(true)
    setError('')
    api.usePhoneCode(code).then(onSignedIn, reason => { setError(errorMessage(reason)); setWorking(false) })
  }
  return (
    <main className="sign-in-page">
      <div className="modal sign-in-card">
        <Brand/>
        <h1>Connect this phone</h1>
        <p className="modal-description">You’ll be signed in to the account that showed the code, and stay signed in on this phone for 90 days.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" disabled={working} onClick={connect}>{working ? 'One moment…' : error ? 'Try again' : 'Connect'}</button>
        <button className="text-button connect-cancel" onClick={onCancel}>Use a name and password instead</button>
      </div>
    </main>
  )
}

const Brand = () => <div className="brand"><div className="brand-mark"><AudioLines size={21} strokeWidth={2.5}/></div><span>musync</span><span className="brand-period">.</span></div>

/** Shown once, after the owner's account is created or recovered. */
export function RecoveryKeyScreen({ recoveryKey, onDone }: { recoveryKey: string; onDone: () => void }) {
  return <main className="sign-in-page"><div className="modal sign-in-card">
    <Brand/>
    <h1>Save your recovery key</h1>
    <p className="modal-description">If you forget your password, this key lets you choose a new one. Keep it in a password manager or on paper.</p>
    <CopyLine text={recoveryKey} label="Copy recovery key"/>
    <p className="modal-description">Musync cannot show it again, but you can make a new one in Settings. An earlier key no longer works.</p>
    <button className="primary-button" onClick={onDone}>I’ve saved it</button>
  </div></main>
}

/** Choose a new password with a code from the owner, a recovery key, or the code in a file on the NAS. */
function Recover({ name, onRecovered, onCancel }: { name: string; onRecovered: (result: SignedIn) => void; onCancel: () => void }) {
  const [values, setValues] = useState({ username: name, code: '', password: '' })
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)
  const change = (changes: Partial<typeof values>) => setValues(current => ({ ...current, ...changes }))
  const submit = (event: FormEvent) => {
    event.preventDefault()
    setWorking(true); setError('')
    api.recover(values.username.trim(), values.code, values.password).then(onRecovered, reason => { setError(errorMessage(reason)); setWorking(false) })
  }
  return <main className="sign-in-page"><form className="modal sign-in-card" onSubmit={submit}>
    <Brand/>
    <h1>Choose a new password</h1>
    <p className="modal-description">Ask the owner of this Musync for a reset code. If you are the owner, use your recovery key.</p>
    <label className="field-label" htmlFor="username">Name</label>
    <input id="username" name="username" className="modal-input" autoComplete="username" autoCapitalize="none" required maxLength={40} value={values.username} onChange={event => change({ username: event.target.value })}/>
    <label className="field-label" htmlFor="recovery-code">Reset code or recovery key</label>
    <input id="recovery-code" name="recovery-code" className="modal-input" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoFocus required maxLength={250} value={values.code} onChange={event => change({ code: event.target.value })}/>
    <label className="field-label" htmlFor="new-password">New password (at least 8 characters)</label>
    <input id="new-password" name="new-password" className="modal-input" type="password" autoComplete="new-password" required minLength={8} value={values.password} onChange={event => change({ password: event.target.value })}/>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="primary-button" disabled={working}>{working ? 'One moment…' : 'Save and sign in'}</button>
    <details className="recover-help"><summary>I’m the owner and lost my key too</summary>
      <p>On your NAS, open the folder that holds Musync’s <b>app</b> folder. Inside <b>app</b>, add a plain text file named <b>reset-code.txt</b> containing a phrase of at least 12 characters that only you know. Enter the same phrase above. It works once; delete the file afterwards.</p>
    </details>
    <button type="button" className="text-button connect-cancel" onClick={onCancel}>Back to sign in</button>
  </form></main>
}

export function SignIn({ needsSetup, onSignedIn }: { needsSetup: boolean; onSignedIn: (result: SignedIn) => void }) {
  const [isRecovering, setIsRecovering] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [working, setWorking] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setWorking(true)
    setError('')
    try {
      onSignedIn(needsSetup ? await api.setUp(username.trim(), password) : { user: await api.signIn(username.trim(), password), recoveryKey: null })
    } catch (reason) {
      setError(errorMessage(reason))
      setWorking(false)
    }
  }

  if (isRecovering) return <Recover name={username} onRecovered={onSignedIn} onCancel={() => setIsRecovering(false)}/>
  return (
    <main className="sign-in-page">
      <form className="modal sign-in-card" onSubmit={event => void submit(event)}>
        <Brand/>
        <h1>{needsSetup ? 'Create your account' : 'Sign in'}</h1>
        {needsSetup && <p className="modal-description">This is the owner’s account. You can add other people afterwards, each with their own favorites and playlists.</p>}
        <label className="field-label" htmlFor="username">Name</label>
        <input id="username" name="username" className="modal-input" autoComplete="username" autoCapitalize="none" autoFocus required maxLength={40} value={username} onChange={event => setUsername(event.target.value)}/>
        <label className="field-label" htmlFor="password">Password{needsSetup && ' (at least 8 characters)'}</label>
        <input id="password" name="password" className="modal-input" type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} required minLength={needsSetup ? 8 : undefined} value={password} onChange={event => setPassword(event.target.value)}/>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" disabled={working}>{working ? 'One moment…' : needsSetup ? 'Create account' : 'Sign in'}</button>
        {!needsSetup && <button type="button" className="text-button connect-cancel" onClick={() => setIsRecovering(true)}>Forgot your password?</button>}
        {isPhoneApp && <a className="text-button connect-cancel" href={PHONE_APP_SERVER}>Server settings</a>}
      </form>
    </main>
  )
}
