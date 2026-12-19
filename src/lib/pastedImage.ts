import { blobAsDataUrl } from './files'

/** The first image in something pasted or dropped, if there is one. */
export function imageFrom(data: DataTransfer | null): File | null {
  if (!data) return null
  const file = [...data.files].find(item => item.type.startsWith('image/'))
  return file ?? [...data.items].find(item => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile() ?? null
}

/** Copied screenshots can be huge, and artwork may be written into every song of an album, so big images are made smaller. */
const LONGEST_SIDE = 1400
const LARGEST_KEPT = 1.5e6

export async function artworkFrom(image: Blob): Promise<string> {
  const bitmap = await createImageBitmap(image)
  try {
    const scale = Math.min(1, LONGEST_SIDE / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && image.size <= LARGEST_KEPT && /^image\/(jpeg|png|webp|gif)$/.test(image.type)) return await blobAsDataUrl(image)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    const context = canvas.getContext('2d')!
    // JPEG has no transparency, so see-through parts become black like the app.
    context.fillStyle = '#000'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally { bitmap.close() }
}
