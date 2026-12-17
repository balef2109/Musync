import { useEffect, useMemo, useRef, useState } from 'react'
import { QrCode, RefreshCw } from 'lucide-react'
import { encode } from 'uqr'
import { connectLink, isOnlyThisComputer, readAddress } from '../lib/phone'
import { readStored, writeStored } from '../lib/storage'
import { api, errorMessage } from '../lib/server'

function QrImage({ text }: { text: string }) {
  const { size, data } = useMemo(() => encode(text, { ecc: 'M', border: 3 }), [text])
  const path = data.flatMap((row, y) => row.map((dark, x) => dark ? `M${x} ${y}h1v1h-1z` : '')).join('')
  return <svg className="phone-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code that connects a phone" shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff"/><path d={path} fill="#111"/></svg>
}

/** Settings: a QR code that signs a phone in to this account. */
export function ConnectPhone() {
  const [address, setAddress] = useState(() => readStored('musync-phone-address', '') || (isOnlyThisComputer(location.origin) ? '' : location.origin))
  const [link, setLink] = useState<{ code: string; address: string } | null>(null)
  const [hasExpired, setHasExpired] = useState(false)
  const [error, setError] = useState('')
  const codeRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!link) return
    codeRef.current?.scrollIntoView({ block: 'nearest' })
    const timer = window.setTimeout(() => { setLink(null); setHasExpired(true) }, 5 * 60 * 1000)
    return () => window.clearTimeout(timer)
  }, [link])

  const showCode = async () => {
    setError('')
    const checked = readAddress(address)
    if ('problem' in checked) { setError(checked.problem); return }
    try {
      const { code } = await api.createPhoneCode()
      setAddress(checked.origin)
      writeStored('musync-phone-address', checked.origin)
      setHasExpired(false)
      setLink({ code, address: checked.origin })
    } catch (reason) { setError(errorMessage(reason)) }
  }

  return <section className="connect-phone"><h2>Connect a phone</h2>
    <p>Scan a code with your phone’s camera to open Musync there, signed in as you.</p>
    <form className="import-folder" onSubmit={event => { event.preventDefault(); void showCode() }}>
      <input className="modal-input" name="phone-address" aria-label="Address your phone uses for Musync" placeholder="http://192.168.1.20:3737" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={address} onChange={event => { setAddress(event.target.value); setLink(null) }}/>
      <button className="secondary-button">{link ? <RefreshCw size={14}/> : <QrCode size={15}/>}{link ? 'New code' : 'Show code'}</button>
    </form>
    <small>This is the address your phone will open. Use your Tailscale address if you also listen away from home.</small>
    {error && <p className="form-error" role="alert">{error}</p>}
    {hasExpired && !link && <p role="status">That code has run out. Show a new one to continue.</p>}
    {link && <div className="phone-code-wrap" ref={codeRef}><QrImage text={connectLink(link.address, link.code)}/><p>Works once, for 5 minutes. Anyone who scans it can sign in as you, so don’t share a picture of it.</p></div>}
  </section>
}
