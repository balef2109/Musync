import { afterEach, describe, expect, it, vi } from 'vitest'
import { findProblem } from './playbackProblem'

const answer = (status: number) => vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status })))
afterEach(() => vi.unstubAllGlobals())

describe('why a song does not play', () => {
  it('tells a missing file from a damaged one', async () => {
    answer(404)
    expect(await findProblem('/song')).toBe('missing')
    answer(206)
    expect(await findProblem('/song')).toBe('unplayable')
    expect(await findProblem(undefined)).toBe('missing')
  })
  it('notices a lost connection and a sign-out', async () => {
    answer(502)
    expect(await findProblem('/song')).toBe('unreachable')
    answer(401)
    expect(await findProblem('/song')).toBe('signedOut')
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError()))
    expect(await findProblem('/song')).toBe('unreachable')
  })
})
