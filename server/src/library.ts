import type { DatabaseSync } from 'node:sqlite'
import type { AutomaticTag, DeleteResult, EditResult, Track } from '../../src/types.ts'
import type { CoverStore } from './covers.ts'
import { transaction } from './db.ts'
import type { User } from './auth.ts'
import { describeFileError, type MusicFiles } from './files.ts'
import { VISIBLE } from './roots.ts'

export const tagNames = ['title', 'artist', 'albumArtist', 'album', 'year', 'genre', 'trackNumber', 'trackCount', 'discNumber', 'discCount', 'composer', 'notes', 'publisher', 'copyright', 'language', 'isrc', 'mood', 'bpm', 'musicalKey', 'lyrics'] as const
export type TagName = typeof tagNames[number]
export type TrackTags = Partial<Record<TagName, string>>
export type TrackEdit = { ids: string[]; changes: TrackTags & { cover?: string } }

type TrackRow = { id: string; path: string; size: number; owner_id: number | null; added_at: number; duration: number; cover: string | null; tags: string; edited_tags: string | null; edited_cover: string | null; found_genre: string | null; found_bpm: number | null; found_key: string | null; energy: number | null }
const selectTracks = `SELECT tracks.id, path, size, owner_id, added_at, duration, tracks.cover, tracks.tags, track_edits.tags AS edited_tags, track_edits.cover AS edited_cover,
    track_genres.genre AS found_genre, track_analysis.bpm AS found_bpm, track_analysis.musical_key AS found_key, energy
  FROM tracks LEFT JOIN track_edits ON track_edits.track_id = tracks.id
    LEFT JOIN track_genres ON track_genres.track_id = tracks.id LEFT JOIN track_analysis ON track_analysis.track_id = tracks.id`

/** Some programs fill in a genre that says nothing about the music. */
export const hasUsefulGenre = (genre?: string) => Boolean(genre?.trim()) && !/^(music|other|unknown( genre)?|undefined|misc(ellaneous)?|none|genre|default|general)$/i.test(genre!.trim())

/** Shared songs belong to the owner of this Musync, and songs in a person's own folder to that person. */
const mayChange = (user: User, ownerId: number | null) => ownerId === null ? user.isAdmin : ownerId === user.id

function toTrack(row: TrackRow, user: User): Track {
  const tags = { ...JSON.parse(row.tags) as TrackTags, ...JSON.parse(row.edited_tags ?? '{}') as TrackTags, rating: undefined }
  // Details Musync worked out only fill gaps; the file's own tags and the owner's edits come first.
  const automatic: AutomaticTag[] = []
  const fill = (name: AutomaticTag, value: string | number | null, missing: boolean) => { if (missing && value) { tags[name] = String(value); automatic.push(name) } }
  fill('genre', row.found_genre, !hasUsefulGenre(tags.genre))
  fill('bpm', row.found_bpm, !(Number.parseFloat(tags.bpm ?? '') > 0))
  fill('musicalKey', row.found_key, !tags.musicalKey?.trim())
  const cover = row.edited_cover ?? row.cover
  return {
    ...tags,
    title: tags.title || 'Untitled',
    artist: tags.artist || 'Unknown artist',
    album: tags.album || 'Unknown album',
    id: row.id,
    duration: row.duration,
    cover: cover ? `/api/covers/${cover}` : '/no-cover.svg',
    audioUrl: `/api/tracks/${row.id}/stream`,
    fileName: row.path.split(/[\\/]/).at(-1),
    source: 'nas',
    addedAt: row.added_at,
    size: row.size,
    ...(!mayChange(user, row.owner_id) && { readOnly: true }),
    ...(automatic.length && { automatic }),
    ...(row.energy !== null && { energy: row.energy }),
  }
}

export function createLibrary(db: DatabaseSync, covers: CoverStore, files: MusicFiles) {
  /** A song as this person sees it, or null if it is not theirs to see. */
  const find = (id: string, user: User) => {
    const row = db.prepare(`${selectTracks} WHERE tracks.id = ? AND ${VISIBLE}`).get(id, user.id, user.id) as TrackRow | undefined
    return row ? toTrack(row, user) : null
  }
  /** Path as stored in the database, never taken from a request. */
  const storedPath = (id: string) => (db.prepare('SELECT path FROM tracks WHERE id = ? AND missing = 0').get(id) as { path: string } | undefined)?.path ?? null
  const ownerOf = (id: string) => db.prepare('SELECT owner_id FROM tracks WHERE id = ?').get(id) as { owner_id: number | null } | undefined
  /** Stops a change before any of it is made. Songs that no longer exist are passed over later. */
  const requireChangeable = (user: User, ids: string[]) => {
    for (const id of new Set(ids)) {
      const song = ownerOf(id)
      if (song && !mayChange(user, song.owner_id)) throw Object.assign(new Error('You can only change songs in your own music folder.'), { statusCode: 403 })
    }
  }

  /** Hand one song's favorites, ratings, plays and playlist places to another copy of it. */
  const handOver = (from: string, to: string, onlyUser: number | null) => {
    const whose = onlyUser === null ? '' : ` AND user_id = ${Number(onlyUser)}`
    db.prepare(`INSERT OR IGNORE INTO favorites (user_id, track_id, added_at) SELECT user_id, ?, added_at FROM favorites WHERE track_id = ?${whose}`).run(to, from)
    db.prepare(`INSERT OR IGNORE INTO ratings (user_id, track_id, rating) SELECT user_id, ?, rating FROM ratings WHERE track_id = ?${whose}`).run(to, from)
    db.prepare(`UPDATE plays SET track_id = ? WHERE track_id = ?${whose}`).run(to, from)
    for (const playlist of db.prepare(`SELECT user_id, id, track_ids FROM playlists WHERE instr(track_ids, ?) > 0${whose}`).all(JSON.stringify(from)) as { user_id: number; id: string; track_ids: string }[]) {
      const ids = [...new Set((JSON.parse(playlist.track_ids) as string[]).map(id => id === from ? to : id))]
      db.prepare('UPDATE playlists SET track_ids = ? WHERE user_id = ? AND id = ?').run(JSON.stringify(ids), playlist.user_id, playlist.id)
    }
  }

  const readSetting = (name: string) => (db.prepare('SELECT value FROM settings WHERE name = ?').get(name) as { value: string } | undefined)?.value === 'true'
  const saveSetting = (name: string, on: boolean) => { db.prepare('INSERT INTO settings (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value').run(name, String(on)) }

  return {
    find,

    /** Every available song this person has not hidden. Lyrics are left out; they are sent per song. */
    list(user: User): Track[] {
      const rows = db.prepare(`${selectTracks} WHERE missing = 0 AND ${VISIBLE} AND tracks.id NOT IN (SELECT track_id FROM hidden_tracks WHERE user_id = ?) ORDER BY added_at DESC, path`).all(user.id, user.id, user.id) as TrackRow[]
      return rows.map(row => ({ ...toTrack(row, user), lyrics: undefined }))
    },

    /** The songs this person has hidden, by artist and title. */
    hidden(user: User): Track[] {
      const rows = db.prepare(`${selectTracks} JOIN hidden_tracks ON hidden_tracks.track_id = tracks.id AND hidden_tracks.user_id = ? WHERE missing = 0 AND ${VISIBLE}`).all(user.id, user.id, user.id) as TrackRow[]
      return rows.map(row => ({ ...toTrack(row, user), lyrics: undefined })).sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title, undefined, { numeric: true }))
    },

    /** Where a song this person may play is stored. */
    pathFor: (id: string, user: User) => (db.prepare(`SELECT path FROM tracks WHERE id = ? AND missing = 0 AND ${VISIBLE}`).get(id, user.id, user.id) as { path: string } | undefined)?.path ?? null,

    count: (user: User) => (db.prepare(`SELECT count(*) AS count FROM tracks WHERE missing = 0 AND ${VISIBLE}`).get(user.id, user.id) as { count: number }).count,

    /** Keep edits in Musync's database and, if the owner chose to, also write them into MP3 files. */
    async edit(edits: TrackEdit[], user: User): Promise<EditResult> {
      requireChangeable(user, edits.flatMap(edit => edit.ids))
      const prepared = await Promise.all(edits.map(async ({ ids, changes: { cover, ...tags } }) => {
        if (cover === undefined || cover.startsWith('/')) return { ids, tags, cover: null }
        const data = cover.match(/^data:image\/[a-z+.-]+;base64,/i)
        const saved = data && await covers.save(Buffer.from(cover.slice(data[0].length), 'base64'))
        if (!saved) throw Object.assign(new Error('That cover is not a picture Musync can save. Use a JPEG, PNG, WebP or GIF.'), { statusCode: 400 })
        return { ids, tags, cover: saved }
      }))
      const current = db.prepare('SELECT tracks.id, track_edits.tags FROM tracks LEFT JOIN track_edits ON track_id = tracks.id WHERE tracks.id = ?')
      const save = db.prepare('INSERT INTO track_edits (track_id, tags, cover) VALUES (?, ?, ?) ON CONFLICT (track_id) DO UPDATE SET tags = excluded.tags, cover = coalesce(excluded.cover, cover)')
      transaction(db, () => {
        for (const { ids, tags, cover } of prepared) {
          for (const id of ids) {
            const previous = current.get(id) as { tags: string | null } | undefined
            if (previous) save.run(id, JSON.stringify({ ...JSON.parse(previous.tags ?? '{}') as TrackTags, ...tags }), cover)
          }
        }
      })
      let problem: string | null = null
      if (this.writesTags(user)) {
        for (const { ids, changes } of edits) {
          for (const id of ids) {
            const file = storedPath(id)
            if (!file) continue
            try {
              const saved = await files.writeTags(file, changes)
              db.prepare('UPDATE tracks SET size = ?, modified_at = ?, fingerprint = ? WHERE id = ?').run(saved.size, saved.modifiedAt, saved.fingerprint, id)
              // Only the tags changed, so what was measured from the sound still holds.
              db.prepare('UPDATE track_analysis SET fingerprint = ? WHERE track_id = ?').run(saved.fingerprint, id)
            } catch (error) { problem = `Saved in Musync, but not every file was changed. ${describeFileError(error)}` }
          }
        }
      }
      return { tracks: [...new Set(edits.flatMap(edit => edit.ids))].map(id => find(id, user)).filter(track => track !== null), problem }
    },

    /** Each library has its own choice about writing edits into the files. */
    writesTags: (user: User) => user.isAdmin ? readSetting('writeTags') : (db.prepare('SELECT write_tags FROM users WHERE id = ?').get(user.id) as { write_tags: number }).write_tags === 1,
    setWritesTags(user: User, on: boolean) {
      if (user.isAdmin) saveSetting('writeTags', on)
      else db.prepare('UPDATE users SET write_tags = ? WHERE id = ?').run(Number(on), user.id)
    },
    findsGenres: () => readSetting('findGenres'),
    setFindsGenres: (on: boolean) => saveSetting('findGenres', on),

    /** Permanently delete music files, and everything Musync knew about them. */
    async deleteFiles(ids: string[], user: User, keep?: string): Promise<DeleteResult> {
      requireChangeable(user, ids)
      const deleted: string[] = []
      let problem: string | null = null
      for (const id of new Set(ids)) {
        const file = storedPath(id)
        if (!file) continue
        try {
          await files.remove(file)
          transaction(db, () => {
            if (keep) handOver(id, keep, null)
            db.prepare('DELETE FROM tracks WHERE id = ?').run(id)
          })
          deleted.push(id)
        } catch (error) { problem = describeFileError(error) }
      }
      return { deleted, problem }
    },

    /** Keep one copy of a song. The others are deleted, or only hidden from this person, and everything attached to them moves to the kept one. */
    async merge(keep: string, others: string[], how: 'delete' | 'hide', user: User): Promise<DeleteResult> {
      const extra = [...new Set(others)].filter(id => id !== keep)
      requireChangeable(user, [keep, ...extra])
      if (!storedPath(keep)) throw Object.assign(new Error('The copy you chose to keep is no longer in the music folder, so nothing was removed.'), { statusCode: 409 })
      if (how === 'delete') return this.deleteFiles(extra, user, keep)
      transaction(db, () => {
        const hide = db.prepare('INSERT OR IGNORE INTO hidden_tracks (user_id, track_id) SELECT ?, id FROM tracks WHERE id = ?')
        for (const id of extra) { handOver(id, keep, user.id); hide.run(user.id, id) }
      })
      return { deleted: extra, problem: null }
    },
  }
}

export type Library = ReturnType<typeof createLibrary>
