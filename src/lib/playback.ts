import { shuffleItems } from './moods'

/** The list being played: its natural order, the order in use, and the last song played from it. */
export type PlaySession = { context: string[]; order: string[]; cursorId: string }

const orderFor = (context: string[], firstId: string, shuffle: boolean) =>
  shuffle ? [firstId, ...shuffleItems(context.filter(id => id !== firstId))] : context

export function startSession(contextIds: string[], trackId: string, shuffle: boolean): PlaySession {
  const unique = [...new Set(contextIds)]
  const context = unique.includes(trackId) ? unique : [trackId, ...unique]
  return { context, order: orderFor(context, trackId, shuffle), cursorId: trackId }
}

export const setSessionShuffle = (session: PlaySession, shuffle: boolean): PlaySession =>
  ({ ...session, order: orderFor(session.context, session.cursorId, shuffle) })

function step(session: PlaySession, available: ReadonlySet<string>, direction: 1 | -1) {
  const start = session.order.indexOf(session.cursorId)
  for (let offset = 1; offset <= session.order.length; offset += 1) {
    const index = start + offset * direction
    const id = session.order.at(index % session.order.length)!
    if (available.has(id)) return { id, wrapped: index >= session.order.length }
  }
  return null
}

/** Move to the next song in the list, skipping deleted songs. Starts over at the end. */
export function advanceSession(session: PlaySession, available: ReadonlySet<string>, shuffle: boolean): PlaySession | null {
  const next = step(session, available, 1)
  if (!next) return null
  if (!shuffle || !next.wrapped) return { ...session, cursorId: next.id }
  // Reshuffle for the next round, without repeating the song that just finished.
  const playable = session.context.filter(id => available.has(id))
  const others = playable.filter(id => id !== session.cursorId)
  const firstId = shuffleItems(others)[0] ?? playable[0]
  return { ...session, order: orderFor(session.context, firstId, true), cursorId: firstId }
}

export function retreatSession(session: PlaySession, available: ReadonlySet<string>): PlaySession | null {
  const previous = step(session, available, -1)
  return previous && { ...session, cursorId: previous.id }
}
