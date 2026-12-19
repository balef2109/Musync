export type PlaybackProblem = 'unreachable' | 'signedOut' | 'missing' | 'unplayable'

/** A browser only says that a song failed. Asking for its first byte tells why. */
export async function findProblem(url: string | undefined): Promise<PlaybackProblem> {
  if (!url) return 'missing'
  if (url.startsWith('blob:')) return 'unplayable'
  try {
    const { ok, status } = await fetch(url, { headers: { Range: 'bytes=0-0' }, cache: 'no-store', signal: AbortSignal.timeout(8000) })
    if (ok) return 'unplayable'
    if (status === 401) return 'signedOut'
    return status >= 500 ? 'unreachable' : 'missing'
  } catch { return 'unreachable' }
}
