import { Check, Info } from 'lucide-react'
import type { Toast } from '../hooks/useToasts'

/** The list is always on the page, because screen readers only announce messages added to one they already know. */
export function Toasts({ toasts, onClose }: { toasts: Toast[]; onClose: (id: number) => void }) {
  return <div className="toasts" role="status" aria-live="polite" aria-atomic="false">
    {toasts.map(({ id, text, isNew, undo }) => <div className={`toast ${isNew ? 'is-new' : ''} ${undo ? 'has-undo' : ''}`} key={id}>
      {isNew ? <Check size={16}/> : <Info size={16}/>}<span>{text}</span>
      {undo && <button onClick={() => { undo(); onClose(id) }}>Undo</button>}
    </div>)}
  </div>
}
