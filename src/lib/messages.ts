import type { PlaybackProblem } from './playbackProblem'

export type Message = { text: string; isNew: boolean }

/** Long names are cut, so the end of the message always fits. */
const short = (name: string) => [...name].length > 36 ? `${[...name].slice(0, 34).join('').trimEnd()}…` : name
const songs = (count: number) => `${count} ${count === 1 ? 'song' : 'songs'}`

const oneSong = (title?: string) => title ? `“${short(title)}”` : 'This song'

/** What to say after adding songs to a playlist or the queue. `title` is the song's, for when there is only one. */
export function addedMessage(name: string, current: string[], saved: string[], title?: string): Message {
  const listName = short(name)
  const all = new Set(saved)
  const before = new Set(current)
  const added = [...all].filter(id => !before.has(id)).length
  const repeated = all.size - added
  if (all.size === 1) {
    const song = oneSong(title)
    return added ? { text: `${song} was added to ${listName}`, isNew: true } : { text: `${song} is already in ${listName}`, isNew: false }
  }
  if (!added) return { text: `All ${songs(repeated)} are already in ${listName}`, isNew: false }
  return { text: `${songs(added)} added to ${listName}${repeated ? `. ${repeated} already there` : ''}`, isNew: true }
}

export const removedMessage = (name: string, count: number, title?: string): Message =>
  ({ text: count === 1 ? `${oneSong(title)} was removed from ${short(name)}` : `${songs(count)} removed from ${short(name)}`, isNew: false })

export const playsNextMessage = (title: string): Message => ({ text: `${oneSong(title)} will play next`, isNew: true })

const reasons: Record<PlaybackProblem, string> = {
  unreachable: 'Musync could not be reached',
  signedOut: 'you are signed out',
  missing: 'its file was not found',
  unplayable: 'its file could not be played',
}

/** For a song that is passed over. The music goes on with the next one. */
export const skippedMessage = (title: string, problem: PlaybackProblem): Message => ({ text: `Skipped ${oneSong(title)}: ${reasons[problem]}`, isNew: false })

/** For when the music stops. */
export function stoppedMessage(problem: PlaybackProblem) {
  if (problem === 'unreachable') return 'The music stopped because Musync could not be reached. Check your connection, then press play.'
  if (problem === 'signedOut') return 'The music stopped because you are signed out. Reload the page to sign in again.'
  return `The music stopped because several songs in a row could not be played.${problem === 'missing' ? ' Check that the drive with your music is connected.' : ''}`
}
