import { describe, expect, it } from 'vitest'
import { advanceSession, retreatSession, setSessionShuffle, startSession, type PlaySession } from './playback'

const all = new Set(['a', 'b', 'c', 'd', 'x'])
const play = (session: PlaySession, count: number, shuffle: boolean, available = all) => {
  const played: string[] = []
  for (let i = 0; i < count; i += 1) { session = advanceSession(session, available, shuffle)!; played.push(session.cursorId) }
  return played
}

describe('play sessions', () => {
  it('stays in the list, in order, and starts over at the end', () => {
    expect(play(startSession(['a', 'b', 'c'], 'b', false), 4, false)).toEqual(['c', 'a', 'b', 'c'])
  })
  it('plays every song once per round when shuffled', () => {
    for (let run = 0; run < 50; run += 1) {
      const played = play(startSession(['a', 'b', 'c', 'd'], 'a', true), 7, true)
      expect([...played.slice(0, 3)].sort()).toEqual(['b', 'c', 'd'])
      expect([...played.slice(3)].sort()).toEqual(['a', 'b', 'c', 'd'])
      expect(played[3]).not.toBe(played[2])
    }
  })
  it('skips deleted songs and stops when none are left', () => {
    const session = startSession(['a', 'b', 'c'], 'a', false)
    expect(play(session, 1, false, new Set(['a', 'c']))).toEqual(['c'])
    expect(advanceSession(session, new Set(), false)).toBeNull()
  })
  it('repeats a one-song list', () => {
    expect(play(startSession(['a'], 'a', false), 2, false)).toEqual(['a', 'a'])
    expect(play(startSession(['a'], 'a', true), 2, true)).toEqual(['a', 'a'])
  })
  it('goes back, including past the start', () => {
    const session = retreatSession(startSession(['a', 'b', 'c'], 'b', false), all)!
    expect(session.cursorId).toBe('a')
    expect(retreatSession(session, all)!.cursorId).toBe('c')
  })
  it('continues from the current song when shuffle is turned off', () => {
    const session = setSessionShuffle(startSession(['a', 'b', 'c', 'd'], 'c', true), false)
    expect(play(session, 1, false)).toEqual(['d'])
  })
})
