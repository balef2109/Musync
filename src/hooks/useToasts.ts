import { useCallback, useEffect, useRef, useState } from 'react'
import type { Message } from '../lib/messages'

export type Toast = Message & { id: number; undo?: () => void }

/** How long a message shows before it fades. Undo needs time to read and reach. The fade itself is in index.css (.toast). */
const SHOWN = 3000
const SHOWN_WITH_UNDO = 6000
const FADE = 400
const MOST = 3

/** Short messages that go away by themselves. */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(0)
  const timers = useRef(new Set<number>())
  useEffect(() => {
    const running = timers.current
    return () => running.forEach(timer => window.clearTimeout(timer))
  }, [])
  const closeToast = useCallback((id: number) => setToasts(current => current.filter(toast => toast.id !== id)), [])
  const showToast = useCallback((message: Message, undo?: () => void) => {
    const id = nextId.current++
    setToasts(current => [...current, { ...message, id, undo }].slice(-MOST))
    const timer = window.setTimeout(() => { timers.current.delete(timer); closeToast(id) }, (undo ? SHOWN_WITH_UNDO : SHOWN) + FADE)
    timers.current.add(timer)
  }, [closeToast])
  return { toasts, showToast, closeToast }
}
