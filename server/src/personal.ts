import type { DatabaseSync } from 'node:sqlite'
import type { PersonalData, Playlist } from '../../src/types.ts'
import { transaction } from './db.ts'
import { VISIBLE } from './roots.ts'

/** Each person's own favorites, playlists, listening history and hidden songs. */
export function createPersonal(db: DatabaseSync) {
  /** Whether this person may use a song at all. */
  const canSee = (userId: number, trackId: string) => Boolean(db.prepare(`SELECT 1 FROM tracks WHERE id = ? AND ${VISIBLE}`).get(trackId, userId, userId))
  const counts = (userId: number, kind: 'play' | 'skip') => Object.fromEntries(
    (db.prepare('SELECT track_id, count(*) AS count FROM plays WHERE user_id = ? AND kind = ? GROUP BY track_id').all(userId, kind) as { track_id: string; count: number }[]).map(row => [row.track_id, row.count]))

  return {
    load(userId: number): PersonalData {
      const history = (db.prepare("SELECT track_id AS trackId, at AS playedAt FROM plays WHERE user_id = ? AND kind = 'play' ORDER BY at DESC, id DESC LIMIT 10000").all(userId) as { trackId: string; playedAt: number }[]).map(event => ({ ...event }))
      return {
        favorites: (db.prepare('SELECT track_id FROM favorites WHERE user_id = ? ORDER BY added_at, rowid').all(userId) as { track_id: string }[]).map(row => row.track_id),
        playlists: (db.prepare('SELECT id, name, track_ids, rules FROM playlists WHERE user_id = ? ORDER BY created_at, rowid').all(userId) as { id: string; name: string; track_ids: string; rules: string | null }[]).map(row => ({ id: row.id, name: row.name, trackIds: JSON.parse(row.track_ids) as string[], ...(row.rules && { rules: JSON.parse(row.rules) as Playlist['rules'] }) })),
        playCounts: counts(userId, 'play'),
        skipCounts: counts(userId, 'skip'),
        recentPlayIds: [...new Set(history.map(event => event.trackId))].slice(0, 50),
        playHistory: history.reverse(),
        ratings: Object.fromEntries((db.prepare('SELECT track_id, rating FROM ratings WHERE user_id = ?').all(userId) as { track_id: string; rating: number }[]).map(row => [row.track_id, row.rating])),
        hiddenCount: (db.prepare(`SELECT count(*) AS count FROM hidden_tracks JOIN tracks ON tracks.id = track_id WHERE user_id = ? AND missing = 0 AND ${VISIBLE}`).get(userId, userId, userId) as { count: number }).count,
      }
    },

    setFavorite(userId: number, trackId: string, favorite: boolean) {
      if (!favorite) db.prepare('DELETE FROM favorites WHERE user_id = ? AND track_id = ?').run(userId, trackId)
      else if (canSee(userId, trackId)) db.prepare('INSERT OR IGNORE INTO favorites (user_id, track_id, added_at) VALUES (?, ?, ?)').run(userId, trackId, Date.now())
    },

    /** A rating from 1 to 5, or 0 to clear it. */
    rate(userId: number, trackId: string, rating: number) {
      if (!rating) db.prepare('DELETE FROM ratings WHERE user_id = ? AND track_id = ?').run(userId, trackId)
      else if (canSee(userId, trackId)) db.prepare('INSERT INTO ratings (user_id, track_id, rating) VALUES (?, ?, ?) ON CONFLICT (user_id, track_id) DO UPDATE SET rating = excluded.rating').run(userId, trackId, rating)
    },

    savePlaylist: (userId: number, { id, name, trackIds, rules }: Playlist) => db.prepare(
      'INSERT INTO playlists (user_id, id, name, track_ids, rules, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, id) DO UPDATE SET name = excluded.name, track_ids = excluded.track_ids, rules = coalesce(excluded.rules, rules)',
    ).run(userId, id, name, JSON.stringify(trackIds), rules ? JSON.stringify(rules) : null, Date.now()),

    deletePlaylist: (userId: number, id: string) => db.prepare('DELETE FROM playlists WHERE user_id = ? AND id = ?').run(userId, id),

    recordPlay(userId: number, trackId: string, kind: 'play' | 'skip') {
      if (canSee(userId, trackId)) db.prepare('INSERT INTO plays (user_id, track_id, kind, at) VALUES (?, ?, ?, ?)').run(userId, trackId, kind, Date.now())
    },

    hide(userId: number, trackIds: string[]) {
      const insert = db.prepare('INSERT OR IGNORE INTO hidden_tracks (user_id, track_id) VALUES (?, ?)')
      transaction(db, () => { for (const id of trackIds) if (canSee(userId, id)) insert.run(userId, id) })
    },

    unhide(userId: number, trackIds: string[]) {
      const remove = db.prepare('DELETE FROM hidden_tracks WHERE user_id = ? AND track_id = ?')
      transaction(db, () => { for (const id of trackIds) remove.run(userId, id) })
    },

    unhideAll: (userId: number) => db.prepare('DELETE FROM hidden_tracks WHERE user_id = ?').run(userId),
  }
}

export type Personal = ReturnType<typeof createPersonal>
