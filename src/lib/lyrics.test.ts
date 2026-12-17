import { afterEach, describe, expect, it, vi } from 'vitest'
import { currentLine, findLyrics, hideTimes, parseLyrics, restoreTimes } from './lyrics'

describe('lyrics', () => {
  it('reads timed lines, repeated times and skips file details', () => {
    const lines = parseLyrics('[ar:Ann]\n[00:10.50]One\n[00:05][00:20.2]Chorus\n')
    expect(lines).toEqual([{ time: 5, text: 'Chorus' }, { time: 10.5, text: 'One' }, { time: 20.2, text: 'Chorus' }])
    expect(currentLine(lines, 2)).toBe(-1)
    expect(currentLine(lines, 12)).toBe(1)
    expect(currentLine(lines, 99)).toBe(2)
  })
  it('keeps plain lyrics as written, including section labels and blank lines', () => {
    const lines = parseLyrics('[Chorus]\r\nla la\r\n\r\nend')
    expect(lines.map(line => line.text)).toEqual(['[Chorus]', 'la la', '', 'end'])
    expect(currentLine(lines, 50)).toBe(-1)
  })
})

describe('editing timed lyrics', () => {
  const timed = '[ar:Ann]\r\n[00:10.50] One\r\n[00:20.00] Two\r\n[00:25.00]\r\n[00:30.00][00:50.00] Three'
  it('shows only the words, and leaves plain lyrics alone', () => {
    expect(hideTimes(timed)).toBe('One\nTwo\n\nThree')
    expect(hideTimes('[Chorus]\nla [live] la')).toBe('[Chorus]\nla [live] la')
  })
  it('changes nothing until the words change', () => expect(restoreTimes(timed, 'One\nTwo\n\nThree')).toBe(timed))
  it('keeps the times of corrected, removed and added lines', () => {
    expect(restoreTimes(timed, 'One\nToo\n\nThree')).toBe('[ar:Ann]\n[00:10.50] One\n[00:20.00] Too\n[00:25.00]\n[00:30.00][00:50.00] Three')
    expect(restoreTimes(timed, 'One\n\nThree')).toBe('[ar:Ann]\n[00:10.50] One\n[00:25.00]\n[00:30.00][00:50.00] Three')
    expect(restoreTimes(timed, 'One\nand a\nhalf\nTwo\n\nThree').split('\n').slice(2, 4)).toEqual(['[00:13.67] and a', '[00:16.84] half'])
    expect(parseLyrics(restoreTimes(timed, 'One\nTwo\n\nThree\nEnd')).at(-1)).toEqual({ time: 50, text: 'End' })
  })
  it('drops the times when the lyrics are replaced, and takes new ones that were pasted', () => {
    expect(restoreTimes(timed, 'Something\nelse')).toBe('Something\nelse')
    expect(restoreTimes(timed, '[00:01.00] New')).toBe('[00:01.00] New')
    expect(restoreTimes(timed, '')).toBe('')
  })
})

describe('finding lyrics', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('does not accept a different song from the search', async () => {
    const song = { trackName: 'Other', artistName: 'Ann', duration: 100, instrumental: false, plainLyrics: 'no', syncedLyrics: null }
    vi.stubGlobal('fetch', async (url: string) => url.includes('/search') ? Response.json([song, { ...song, trackName: 'Zebra (Remastered)', artistName: 'ANN', duration: 102, plainLyrics: 'yes' }, { ...song, trackName: 'Zebra', duration: 300 }]) : new Response('{}', { status: 404 }))
    expect(await findLyrics({ title: 'Zebra', artist: 'Ann', album: 'Alpha', duration: 100.4 })).toEqual({ lyrics: 'yes' })
    expect(await findLyrics({ title: 'Lion', artist: 'Ann', album: 'Alpha', duration: 100 })).toBeNull()
  })
})
