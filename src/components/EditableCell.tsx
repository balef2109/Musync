import { useEffect, useRef, useState } from 'react'
import type { EditableField } from '../types'

export function EditableCell({ value, field, suggestions, onCommit, className = '' }: { value?: string; field: EditableField; suggestions: () => string[]; onCommit?: (value: string) => void; className?: string }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value || '')
  const [showSuggestions, setShowSuggestions] = useState(false)
  const cancelEditing = useRef(false)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editing) inputRef.current?.focus() }, [editing])
  const matches = !editing ? [] : suggestions().filter(item => !draft.trim() || item.toLocaleLowerCase().includes(draft.trim().toLocaleLowerCase())).slice(0, 8)
  if (!onCommit) return <span className={`track-cell-value ${className}`} title={value}>{value || '—'}</span>
  if (editing) return <span className="track-cell-edit-wrap"><input ref={inputRef} className="track-cell-editor" value={draft} aria-label={`Edit ${field}`} aria-autocomplete="list" aria-expanded={showSuggestions && matches.length > 0} onChange={event => { setDraft(event.target.value); setShowSuggestions(true) }} onBlur={() => { if (cancelEditing.current) { cancelEditing.current = false; return } const next = draft.trim(); if (next !== (value || '')) onCommit(next); setEditing(false); setShowSuggestions(false) }} onKeyDown={event => { if (event.key === 'Enter') inputRef.current?.blur(); if (event.key === 'Escape') { cancelEditing.current = true; setDraft(value || ''); setShowSuggestions(false); setEditing(false) } }} onClick={event => event.stopPropagation()}/>{showSuggestions && matches.length > 0 && <span className="track-cell-suggestions" role="listbox">{matches.map(item => <button type="button" role="option" key={item} onMouseDown={event => event.preventDefault()} onClick={() => { onCommit(item); setDraft(item); setShowSuggestions(false); setEditing(false) }}>{item}</button>)}</span>}</span>
  return <button type="button" className={`track-cell-value ${className}`} title={value ? `${value}\nDouble-click to edit` : 'Double-click to edit'} onDoubleClick={event => { event.stopPropagation(); setDraft(value || ''); setEditing(true) }}>{value || '—'}</button>
}
