import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

const GAP = 56
const PIXELS_PER_SECOND = 38

/** One line of text that scrolls by itself when it is too long to fit, so it never changes the layout. */
export function ScrollingText({ text }: { text: string }) {
  const boxRef = useRef<HTMLSpanElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const [distance, setDistance] = useState(0)

  useLayoutEffect(() => {
    const box = boxRef.current
    const content = textRef.current
    if (!box || !content) return
    const measure = () => setDistance(content.offsetWidth > box.clientWidth + 1 ? content.offsetWidth + GAP : 0)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    observer.observe(content)
    return () => observer.disconnect()
  }, [text])

  return <span ref={boxRef} className={`scrolling-text ${distance ? 'scrolls' : ''}`} title={text} style={{ '--scroll-distance': `${-distance}px`, '--scroll-time': `${distance / PIXELS_PER_SECOND}s` } as CSSProperties}>
    <span className="scrolling-text-track" key={text}><span ref={textRef}>{text}</span>{distance > 0 && <span aria-hidden="true" style={{ paddingLeft: GAP }}>{text}</span>}</span>
  </span>
}
