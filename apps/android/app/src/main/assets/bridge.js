// Android's web view has no lock screen controls and cannot save files made by a page.
// This gives the Musync page both, by passing them to the app.
(() => {
  if (window !== window.top || !window.MusyncApp) return
  const app = window.MusyncApp
  const send = message => app.postMessage(JSON.stringify(message))
  const handlers = {}
  let metadata = null
  let playbackState = 'none'

  window.MediaMetadata = class MediaMetadata {
    constructor({ title = '', artist = '', album = '', artwork = [] } = {}) { Object.assign(this, { title, artist, album, artwork }) }
  }
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: {
    get metadata() { return metadata },
    set metadata(value) {
      metadata = value
      send({ type: 'song', title: value?.title ?? '', artist: value?.artist ?? '', album: value?.album ?? '', artwork: value?.artwork?.[0]?.src ?? '' })
    },
    get playbackState() { return playbackState },
    set playbackState(value) { playbackState = value; send({ type: 'state', playing: value === 'playing' }) },
    setActionHandler(action, handler) { handlers[action] = handler },
    setPositionState(state) { send({ type: 'position', duration: state?.duration ?? 0, position: state?.position ?? 0 }) },
  } })
  // Songs kept on the phone for listening with no connection. The page listens for news of them.
  const listeners = new Set()
  let lastStatus = null
  window.musyncDownloads = {
    send,
    listen(listener) {
      listeners.add(listener)
      if (lastStatus) listener(lastStatus)
      return () => listeners.delete(listener)
    },
  }
  app.onmessage = event => {
    const details = JSON.parse(event.data)
    if (details.type === 'downloads-status') { lastStatus = details; listeners.forEach(listener => listener(details)); return }
    handlers[details.action]?.(details)
  }

  const PART = 384 * 1024 // Divides by three, so the parts join into one Base64 text.
  const save = async (url, name) => {
    const blob = await (await fetch(url)).blob()
    const id = String(Math.random())
    send({ type: 'file-start', id, name, mime: blob.type })
    try {
      for (let start = 0; start < blob.size; start += PART) {
        const bytes = new Uint8Array(await blob.slice(start, start + PART).arrayBuffer())
        let text = ''
        for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192))
        send({ type: 'file-part', id, data: btoa(text) })
      }
      send({ type: 'file-end', id })
    } catch { send({ type: 'file-failed', id }) }
  }
  const click = HTMLAnchorElement.prototype.click
  HTMLAnchorElement.prototype.click = function () {
    if (this.href.startsWith('blob:') && this.hasAttribute('download')) void save(this.href, this.download)
    else click.call(this)
  }
})()
