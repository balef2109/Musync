import { describe, expect, it } from 'vitest'
import { addedMessage, removedMessage, skippedMessage, stoppedMessage } from './messages'

describe('the message after saving to a playlist', () => {
  it('names a single song', () => {
    expect(addedMessage('EDM', ['a'], ['b'], 'Faded')).toEqual({ text: '“Faded” was added to EDM', isNew: true })
    expect(addedMessage('EDM', ['a', 'b'], ['b'], 'Faded')).toEqual({ text: '“Faded” is already in EDM', isNew: false })
  })
  it('shortens long names', () => {
    expect(addedMessage('EDM', [], ['a'], 'A very long song title that goes on and on').text).toBe('“A very long song title that goes o…” was added to EDM')
  })
  it('counts several songs, and the ones already there', () => {
    expect(addedMessage('EDM', [], ['a', 'b']).text).toBe('2 songs added to EDM')
    expect(addedMessage('EDM', ['a'], ['a', 'b', 'c'])).toEqual({ text: '2 songs added to EDM. 1 already there', isNew: true })
    expect(addedMessage('EDM', ['a', 'b'], ['a', 'b'])).toEqual({ text: 'All 2 songs are already in EDM', isNew: false })
  })
})

describe('other messages', () => {
  it('says what was removed', () => {
    expect(removedMessage('EDM', 1, 'Faded').text).toBe('“Faded” was removed from EDM')
    expect(removedMessage('the queue', 4).text).toBe('4 songs removed from the queue')
  })
  it('says why a song did not play', () => {
    expect(skippedMessage('Faded', 'missing').text).toBe('Skipped “Faded”: its file was not found')
    expect(stoppedMessage('missing')).toContain('drive')
    expect(stoppedMessage('unplayable')).not.toContain('drive')
  })
})
