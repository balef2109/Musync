import { useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** A line to copy, such as a code. If copying is blocked, the text is left selected so it can be copied by hand. */
export function CopyLine({ text, label }: { text: string; label: string }) {
  const codeRef = useRef<HTMLElement>(null)
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    // The modern way needs https, which a NAS at home rarely has.
    const done = await navigator.clipboard?.writeText(text).then(() => true, () => false)
    if (done) { setCopied(true); return }
    getSelection()?.selectAllChildren(codeRef.current!)
    setCopied(document.execCommand('copy'))
  }
  return <div className="import-line"><code ref={codeRef}>{text}</code><button type="button" className="icon-button tiny" onClick={() => void copy()} aria-label={copied ? 'Copied' : label} title={copied ? 'Copied' : label}>{copied ? <Check size={14}/> : <Copy size={14}/>}</button></div>
}
