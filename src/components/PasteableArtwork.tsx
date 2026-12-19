import { useEffect, useEffectEvent, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { artworkFrom, imageFrom } from '../lib/pastedImage'

const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')

/** `empty` is shown in place of the picture while there is none. */
type PasteableArtworkProps = { src: string; alt: string; className?: string; empty?: ReactNode; onImage: (cover: string) => void }

/**
 * Artwork that a copied image can be pasted onto: with ⌘V or Ctrl+V anywhere in the window, or from the menu that
 * right-clicking (or a long press) opens. Browsers only offer Paste in that menu on something editable, and a right-click
 * on a picture opens the picture's own menu instead, so an empty editable layer lies over the art. Nothing typed into it stays.
 */
export function PasteableArtwork({ src, alt, className, empty, onImage }: PasteableArtworkProps) {
  const boxRef = useRef<HTMLDivElement>(null)
  const layerRef = useRef<HTMLDivElement>(null)
  const [message, setMessage] = useState('')
  const addImage = async (image: File | null, ontoArt: boolean) => {
    if (!image) { if (ontoArt) setMessage('No image to paste'); return }
    try { onImage(await artworkFrom(image)); setMessage('') } catch { setMessage('That image can’t be used') }
  }
  const pasted = useEffectEvent((image: File | null, ontoArt: boolean) => void addImage(image, ontoArt))
  useEffect(() => {
    const box = boxRef.current
    const onPaste = (event: ClipboardEvent) => {
      const image = imageFrom(event.clipboardData)
      const ontoArt = Boolean(box?.contains(event.target as Node))
      // Text pasted into a text box stays ordinary pasting.
      if (!image && !ontoArt) return
      event.preventDefault()
      pasted(image, ontoArt)
    }
    const layer = layerRef.current
    const keepEmpty = (event: InputEvent) => event.preventDefault()
    document.addEventListener('paste', onPaste)
    layer?.addEventListener('beforeinput', keepEmpty)
    return () => { document.removeEventListener('paste', onPaste); layer?.removeEventListener('beforeinput', keepEmpty) }
  }, [])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 4000)
    return () => window.clearTimeout(timer)
  }, [message])
  const drop = (event: DragEvent) => { event.preventDefault(); void addImage(imageFrom(event.dataTransfer), true) }

  return <div ref={boxRef} className="pasteable-art" onDragOver={event => event.preventDefault()} onDrop={drop}>
    {src || !empty ? <img className={className} src={src} alt={alt} draggable={false}/> : empty}
    <div ref={layerRef} className="pasteable-art-layer" contentEditable suppressContentEditableWarning role="textbox" aria-label="Paste a copied image to replace the artwork"
      title={`Right-click and choose Paste, or press ${isMac ? '⌘V' : 'Ctrl+V'}, to use a copied image`} onInput={event => { event.currentTarget.textContent = '' }}/>
    {message && <span className="pasteable-art-message" role="status">{message}</span>}
  </div>
}
