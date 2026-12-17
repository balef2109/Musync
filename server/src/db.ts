import { randomUUID } from 'node:crypto'
import { accessSync, constants, existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// Each entry upgrades the database by one version. Never change one that has shipped; add another.
const migrations = [`
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE tracks (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,
    size INTEGER NOT NULL,
    modified_at INTEGER NOT NULL,
    fingerprint TEXT NOT NULL,
    missing INTEGER NOT NULL DEFAULT 0,
    added_at INTEGER NOT NULL,
    duration REAL NOT NULL,
    cover TEXT,
    tags TEXT NOT NULL
  );
  CREATE INDEX tracks_fingerprint ON tracks(fingerprint);
  CREATE TABLE track_edits (
    track_id TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    tags TEXT NOT NULL,
    cover TEXT
  );
  CREATE TABLE favorites (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    added_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, track_id)
  );
  CREATE TABLE hidden_tracks (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    PRIMARY KEY (user_id, track_id)
  );
  CREATE TABLE playlists (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    track_ids TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, id)
  );
  CREATE TABLE plays (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('play', 'skip')),
    at INTEGER NOT NULL
  );
  CREATE INDEX plays_user ON plays(user_id, kind, at);
`, `
  CREATE TABLE ratings (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    PRIMARY KEY (user_id, track_id)
  );
  CREATE TABLE settings (
    name TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`, `
  CREATE TABLE track_analysis (
    track_id TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    fingerprint TEXT NOT NULL,
    version INTEGER NOT NULL,
    bpm INTEGER,
    musical_key TEXT,
    energy REAL
  );
  CREATE TABLE track_genres (
    track_id TEXT PRIMARY KEY REFERENCES tracks(id) ON DELETE CASCADE,
    genre TEXT,
    genre_key TEXT NOT NULL,
    genre_checked_at INTEGER NOT NULL
  );
`, `
  ALTER TABLE users ADD COLUMN folder TEXT;
  ALTER TABLE users ADD COLUMN shared_library INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE users ADD COLUMN write_tags INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN recovery_hash TEXT;
  ALTER TABLE users ADD COLUMN recovery_at INTEGER;
  ALTER TABLE users ADD COLUMN reset_hash TEXT;
  ALTER TABLE users ADD COLUMN reset_expires INTEGER;
  ALTER TABLE tracks ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE;
  CREATE INDEX tracks_owner ON tracks(owner_id);
  ALTER TABLE playlists ADD COLUMN rules TEXT;
`, `
  ALTER TABLE users ADD COLUMN profile TEXT;
  UPDATE users SET profile = substr(folder, 1, instr(folder || '/', '/') - 1) WHERE folder IS NOT NULL;
`]

export function openDatabase(dataDir: string) {
  mkdirSync(dataDir, { recursive: true })
  try { accessSync(dataDir, constants.W_OK) } catch { throw new Error(`Musync is not allowed to save its data in ${dataDir}. Check that folder's permissions.`) }
  const db = new DatabaseSync(path.join(dataDir, 'musync.db'))
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000')
  const { user_version: version } = db.prepare('PRAGMA user_version').get() as { user_version: number }
  if (version > migrations.length) throw new Error('This database was made by a newer version of Musync. Update Musync to open it.')
  // Keep a copy from before the upgrade, so an update can be undone.
  const backup = path.join(dataDir, `musync-before-version-${migrations.length}.db`)
  if (version > 0 && version < migrations.length && !existsSync(backup)) db.prepare('VACUUM INTO ?').run(backup)
  for (let index = version; index < migrations.length; index += 1) {
    transaction(db, () => db.exec(`${migrations[index]}; PRAGMA user_version = ${index + 1}`))
  }
  return db
}

/** Tells this Musync apart from others, so the phone app only sends its sign-in to the server it belongs to. */
export function readServerId(db: DatabaseSync) {
  db.prepare("INSERT INTO settings (name, value) VALUES ('serverId', ?) ON CONFLICT (name) DO NOTHING").run(randomUUID())
  return (db.prepare("SELECT value FROM settings WHERE name = 'serverId'").get() as { value: string }).value
}

export function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = run()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
