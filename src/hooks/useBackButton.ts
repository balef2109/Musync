import { useEffect, useEffectEvent, useRef } from 'react'

/** Give each screen a place in the browser's history, so the back button and back swipe return to the previous one.
 *  `detail` is remembered with the screen, but changing it is not a new step back. */
export function useBackButton<View, Detail>(view: View, detail: Detail, onReturn: (view: View, detail?: Detail) => void) {
  const key = JSON.stringify(view)
  const startedRef = useRef(false)
  const returnTo = useEffectEvent(onReturn)

  useEffect(() => {
    if (JSON.stringify(history.state?.musyncView) === key) { startedRef.current = true; return }
    const state = { musyncView: JSON.parse(key) as View }
    if (startedRef.current) { history.pushState(state, ''); window.scrollTo(0, 0) }
    else history.replaceState(state, '')
    startedRef.current = true
  }, [key])

  // After the effect above, so the detail lands on the screen that is now showing.
  useEffect(() => { history.replaceState({ ...history.state, musyncDetail: detail }, '') }, [key, detail])

  useEffect(() => {
    const onPopState = (event: PopStateEvent) => { if (event.state?.musyncView) returnTo(event.state.musyncView, event.state.musyncDetail) }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])
}
