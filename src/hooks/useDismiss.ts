import { useEffect, useEffectEvent } from 'react'

/** While a popup is open, close it on Escape or on a press outside it. `inside` selects the popup and the button that toggles it. */
export function useDismiss(open: boolean, inside: string, onClose: (byEscape: boolean) => void) {
  const close = useEffectEvent(onClose)
  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => { if (!(event.target instanceof Element && event.target.closest(inside))) close(false) }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') close(true) }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open, inside])
}
