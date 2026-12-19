/** Musync's record artwork, kept inside the page so it shows even with no connection. Matches public/no-cover.svg. */
export const DEFAULT_COVER = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#26211e"/><circle cx="100" cy="100" r="56" fill="none" stroke="#51463e" stroke-width="3"/><circle cx="100" cy="100" r="38" fill="none" stroke="#3b332d" stroke-width="2"/><circle cx="100" cy="100" r="14" fill="#e0875b"/><circle cx="100" cy="100" r="4" fill="#26211e"/></svg>')}`

/**
 * Any picture that fails to load, such as artwork while offline, shows the record artwork instead of the browser's
 * broken-image icon. One listener covers every picture, including ones added later. Image errors don't bubble, so it
 * listens while the event travels down.
 */
export function showDefaultForBrokenImages(root: Document = document) {
  const onError = (event: Event) => {
    const image = event.target
    if (!(image instanceof HTMLImageElement) || image.src === DEFAULT_COVER) return
    image.removeAttribute('srcset')
    image.src = DEFAULT_COVER
  }
  root.addEventListener('error', onError, true)
  // Pictures that already failed before this ran.
  root.querySelectorAll('img').forEach(image => { if (image.complete && image.naturalWidth === 0 && image.getAttribute('src')) onError({ target: image } as unknown as Event) })
  return () => root.removeEventListener('error', onError, true)
}
