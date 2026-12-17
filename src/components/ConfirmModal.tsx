import type { ReactNode } from 'react'
import { AlertTriangle, X } from 'lucide-react'

type ConfirmModalProps = { title: string; action: ReactNode; onClose: () => void; onConfirm: () => void; children: ReactNode }

export function ConfirmModal({ title, action, onClose, onConfirm, children }: ConfirmModalProps) {
  return <div className="modal-backdrop delete-confirm-backdrop" onClick={onClose}><div className="modal delete-confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="delete-confirm-title" onClick={event => event.stopPropagation()}>
    <div className="delete-warning-icon"><AlertTriangle size={21}/></div>
    <div className="modal-heading"><div><span className="section-kicker">PLEASE CONFIRM</span><h3 id="delete-confirm-title">{title}</h3></div><button className="icon-button" onClick={onClose} aria-label="Close" title="Close"><X size={18}/></button></div>
    {children}
    <div className="modal-actions"><button className="secondary-button" autoFocus onClick={onClose}>Cancel</button><button className="danger-confirm-button" onClick={onConfirm}>{action}</button></div>
  </div></div>
}
