import { useCallback, useEffect, useState } from 'react'
import App from './App'
import { ConnectScreen, RecoveryKeyScreen, SignIn } from './components/SignIn'
import { codeFromHash } from './lib/phone'
import { api, errorMessage } from './lib/server'
import type { ServerUser } from './types'

type State = { view: 'loading' } | { view: 'local' } | { view: 'signIn'; needsSetup: boolean } | { view: 'recoveryKey'; user: ServerUser; recoveryKey: string } | { view: 'server'; user: ServerUser } | { view: 'error'; message: string }

/** Decides between signing in to a Musync server and running from this browser alone. */
export default function Root() {
  const [state, setState] = useState<State>({ view: 'loading' })
  const connect = useCallback(() => {
    api.status().then(status => setState(
      !status ? { view: 'local' } : status.user ? { view: 'server', user: status.user } : { view: 'signIn', needsSetup: status.needsSetup },
    )).catch(error => setState({ view: 'error', message: errorMessage(error) }))
  }, [])
  const showSignIn = useCallback(() => setState({ view: 'signIn', needsSetup: false }), [])
  useEffect(connect, [connect])
  const [phoneCode, setPhoneCode] = useState(() => codeFromHash(location.hash))
  useEffect(() => {
    // Take the code out of the address, so it is not left in the browser's history. Scanning again may reuse this tab.
    const takeCode = () => {
      const code = codeFromHash(location.hash)
      if (!code) return
      setPhoneCode(code)
      history.replaceState(history.state, '', location.pathname)
    }
    takeCode()
    window.addEventListener('hashchange', takeCode)
    return () => window.removeEventListener('hashchange', takeCode)
  }, [])

  if (state.view === 'loading') return null
  if (state.view === 'error') return <main className="sign-in-page"><div className="modal sign-in-card"><h1>Can’t open your library</h1><p className="modal-description">{state.message}</p><button className="primary-button" onClick={connect}>Try again</button></div></main>
  if (phoneCode && state.view !== 'local') return <ConnectScreen key={phoneCode} code={phoneCode} onSignedIn={user => { setPhoneCode(null); setState({ view: 'server', user }) }} onCancel={() => setPhoneCode(null)}/>
  if (state.view === 'signIn') return <SignIn needsSetup={state.needsSetup} onSignedIn={({ user, recoveryKey }) => setState(recoveryKey ? { view: 'recoveryKey', user, recoveryKey } : { view: 'server', user })}/>
  if (state.view === 'recoveryKey') return <RecoveryKeyScreen recoveryKey={state.recoveryKey} onDone={() => setState({ view: 'server', user: state.user })}/>
  if (state.view === 'server') return <App key={state.user.id} server={{ user: state.user, onSignedOut: showSignIn, onUserChanged: user => setState({ view: 'server', user }) }}/>
  return <App/>
}
