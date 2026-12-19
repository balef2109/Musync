import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'

/** The screen this browser tab showed before it was reloaded, if any. Browsers keep history entries across a reload. */
export function savedView<View, Detail>(): { view: View; detail?: Detail } | null {
  const state = globalThis.history?.state
  return state?.musyncView ? { view: state.musyncView as View, detail: state.musyncDetail as Detail | undefined } : null
}

/** Scroll to `top` once the page is tall enough, which can take a moment while songs load. Stops if the person scrolls first. */
function restoreScroll(top: number, waitMs: number) {
  if (top <= 0) return
  const started = performance.now()
  let stopped = false
  const stop = () => { stopped = true }
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const
  events.forEach(name => window.addEventListener(name, stop, { once: true, passive: true }))
  const tryNow = () => {
    if (stopped) return
    const room = document.documentElement.scrollHeight - window.innerHeight
    if (room >= top || performance.now() - started > waitMs) {
      window.scrollTo(0, Math.min(top, room))
      events.forEach(name => window.removeEventListener(name, stop))
      return
    }
    requestAnimationFrame(tryNow)
  }
  requestAnimationFrame(tryNow)
}

/** Give each screen a place in the browser's history, so the back button and back swipe return to the previous one,
 *  at the spot it was scrolled to, and a reload reopens it. `detail` is remembered with the screen, but changing it is
 *  not a new step back. */
export function useBackButton<View, Detail>(view: View, detail: Detail, onReturn: (view: View, detail?: Detail) => void) {
  const key = JSON.stringify(view)
  const startedRef = useRef(false)
  const scrollRef = useRef(0)
  const saveTimerRef = useRef(0)
  const returnTo = useEffectEvent(onReturn)

  const saveScroll = () => {
    window.clearTimeout(saveTimerRef.current)
    if (history.state?.musyncView) history.replaceState({ ...history.state, musyncScroll: scrollRef.current }, '')
  }

  // A layout effect runs before the browser reports the new screen's scroll, so the old screen's spot is still known.
  useLayoutEffect(() => {
    if (JSON.stringify(history.state?.musyncView) === key) { startedRef.current = true; return }
    const state = { musyncView: JSON.parse(key) as View }
    if (startedRef.current) { saveScroll(); history.pushState(state, ''); window.scrollTo(0, 0); scrollRef.current = 0 }
    else history.replaceState(state, '')
    startedRef.current = true
  }, [key])

  // After the effect above, so the detail lands on the screen that is now showing.
  useEffect(() => { history.replaceState({ ...history.state, musyncDetail: detail }, '') }, [key, detail])

  useEffect(() => {
    // The app puts the spot back itself, once the screen has drawn its songs.
    history.scrollRestoration = 'manual'
    restoreScroll(history.state?.musyncScroll ?? 0, 8000)
    const onScroll = () => {
      scrollRef.current = window.scrollY
      // Saved a moment after scrolling stops, because browsers limit how often history can be written.
      window.clearTimeout(saveTimerRef.current)
      saveTimerRef.current = window.setTimeout(saveScroll, 400)
    }
    const onPopState = (event: PopStateEvent) => {
      window.clearTimeout(saveTimerRef.current)
      if (!event.state?.musyncView) return
      returnTo(event.state.musyncView, event.state.musyncDetail)
      restoreScroll(event.state.musyncScroll ?? 0, 3000)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', saveScroll)
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', saveScroll)
      window.removeEventListener('popstate', onPopState)
    }
  }, [])
}
