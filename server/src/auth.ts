import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { DatabaseSync } from 'node:sqlite'
import type { ServerUser } from '../../src/types.ts'
import { transaction } from './db.ts'

export type User = ServerUser
type UserRow = { id: number; username: string; password_hash: string; is_admin: number; profile: string | null; folder: string | null; shared_library: number; recovery_hash: string | null; recovery_at: number | null; reset_hash: string | null; reset_expires: number | null }

const DAY = 24 * 60 * 60 * 1000
export const SESSION_DAYS = 90
const PHONE_CODE_LIFE = 5 * 60 * 1000
const RESET_CODE_LIFE = DAY
const RESET_FILE_MINIMUM = 12
const ATTEMPT_LIMIT = 10
const ATTEMPT_WINDOW = 15 * 60 * 1000

const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) =>
  scrypt(password.normalize('NFKC'), salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key)))

async function hashPassword(password: string) {
  const salt = randomBytes(16)
  return `${salt.toString('base64')}:${(await derive(password, salt)).toString('base64')}`
}

async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(':').map(part => Buffer.from(part, 'base64'))
  return timingSafeEqual(await derive(password, salt), key)
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const toUser = (row: UserRow): User => ({ id: row.id, username: row.username, isAdmin: row.is_admin === 1, profile: row.profile, folder: row.folder, sharedLibrary: row.shared_library === 1 })

/** Letters and digits that are hard to mix up: no I, L, O or U. */
const CODE_LETTERS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
/** Groups of four, so a code is easy to read out or copy from paper. Each character holds 5 random bits. */
const createCode = (groups: number) => Array.from({ length: groups }, () => [...randomBytes(4)].map(byte => CODE_LETTERS[byte % 32]).join('')).join('-')
/** Spaces, dashes, case and look-alike letters do not matter. */
const readCode = (typed: string) => typed.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')

export class AuthError extends Error {
  statusCode: number
  constructor(message: string, statusCode: number) { super(message); this.statusCode = statusCode }
}

export function createAuth(db: DatabaseSync, resetFile: string) {
  const attempts = new Map<string, { count: number; since: number }>()
  /** Codes that sign a phone in once, by their hash. Kept in memory only, so a restart cancels them. */
  const phoneCodes = new Map<string, { userId: number; expiresAt: number }>()
  const cancelPhoneCodes = (userId: number) => { for (const [hash, code] of phoneCodes) if (code.userId === userId || code.expiresAt <= Date.now()) phoneCodes.delete(hash) }
  // Checked for unknown names too, so response time does not reveal which names exist.
  const decoy = hashPassword(randomBytes(16).toString('hex'))

  const findByName = (username: string) => db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined
  const needsSetup = () => !db.prepare('SELECT 1 FROM users LIMIT 1').get()

  const insertUser = (username: string, hash: string, isAdmin: boolean): User => {
    const { lastInsertRowid } = db.prepare('INSERT INTO users (username, password_hash, is_admin, created_at) VALUES (?, ?, ?, ?)').run(username, hash, Number(isAdmin), Date.now())
    return { id: Number(lastInsertRowid), username, isAdmin, profile: null, folder: null, sharedLibrary: true }
  }

  const failedTooOften = (key: string) => {
    const now = Date.now()
    for (const [name, attempt] of attempts) if (now - attempt.since > ATTEMPT_WINDOW) attempts.delete(name)
    return (attempts.get(key)?.count ?? 0) >= ATTEMPT_LIMIT
  }
  const countFailure = (key: string) => {
    const attempt = attempts.get(key) ?? { count: 0, since: Date.now() }
    attempts.set(key, { ...attempt, count: attempt.count + 1 })
  }

  /** Replaces the earlier key. Only its hash is kept, so it can be shown just this once. */
  const newRecoveryKey = (userId: number) => {
    const key = createCode(6)
    db.prepare('UPDATE users SET recovery_hash = ?, recovery_at = ? WHERE id = ?').run(hashToken(readCode(key)), Date.now(), userId)
    return key
  }

  /** The code in the owner's reset file, if it has not been used before. Being able to place the file proves they run the NAS. */
  const resetFileCode = async () => {
    const text = (await readFile(resetFile, 'utf8').catch(() => '')).replace(/^\uFEFF/, '').trim()
    if (text.length < RESET_FILE_MINIMUM || text.length > 200) return null
    const used = db.prepare("SELECT value FROM settings WHERE name = 'usedResetFile'").get() as { value: string } | undefined
    return used?.value === hashToken(text) ? null : text
  }

  return {
    needsSetup,

    recoveryKeyCreatedAt: (userId: number) => (db.prepare('SELECT recovery_at FROM users WHERE id = ?').get(userId) as { recovery_at: number | null }).recovery_at,
    /** For a new account, whose password was only just typed. */
    firstRecoveryKey: (user: User) => newRecoveryKey(user.id),
    async replaceRecoveryKey(user: User, password: string) {
      await this.checkPassword(user, password)
      return newRecoveryKey(user.id)
    },

    /** A code the owner passes on to someone who forgot their password. Their current password keeps working until it is used. */
    createResetCode(userId: number) {
      const row = db.prepare('SELECT is_admin FROM users WHERE id = ?').get(userId) as { is_admin: number } | undefined
      if (!row) throw new AuthError('That account was not found.', 404)
      if (row.is_admin) throw new AuthError('Use your recovery key to reset your own password.', 409)
      const code = createCode(3)
      db.prepare('UPDATE users SET reset_hash = ?, reset_expires = ? WHERE id = ?').run(hashToken(readCode(code)), Date.now() + RESET_CODE_LIFE, userId)
      return code
    },

    /** Set a new password with a reset code, a recovery key or the owner's reset file. Each works once. */
    async recover(username: string, code: string, password: string, address: string) {
      // Counted per device rather than per name, so trying many names does not give more guesses.
      const key = `recover ${address}`
      if (failedTooOften(key)) throw new AuthError('Too many attempts. Wait 15 minutes and try again.', 429)
      countFailure(key)
      const typed = hashToken(readCode(code))
      const fileCode = await resetFileCode()
      const hash = await hashPassword(password)
      const recovered = transaction(db, () => {
        const row = findByName(username)
        if (!row) return null
        const byCode = row.reset_hash === typed && (row.reset_expires ?? 0) > Date.now()
        const byKey = row.recovery_hash === typed
        const byFile = row.is_admin === 1 && fileCode !== null && hashToken(fileCode) === hashToken(code.trim())
        if (!byCode && !byKey && !byFile) return null
        if (byFile) db.prepare("INSERT INTO settings (name, value) VALUES ('usedResetFile', ?) ON CONFLICT (name) DO UPDATE SET value = excluded.value").run(hashToken(fileCode))
        db.prepare('UPDATE users SET password_hash = ?, reset_hash = NULL, reset_expires = NULL WHERE id = ?').run(hash, row.id)
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.id)
        return { user: toUser(row), recoveryKey: row.is_admin ? newRecoveryKey(row.id) : null }
      })
      if (!recovered) throw new AuthError('That name and code don’t go together, or the code was already used or has run out.', 400)
      attempts.delete(key)
      cancelPhoneCodes(recovered.user.id)
      return recovered
    },

    /** Create the first account. Only possible while there are none. */
    async setUp(username: string, password: string) {
      const hash = await hashPassword(password)
      return transaction(db, () => {
        if (!needsSetup()) throw new AuthError('Musync is already set up. Sign in instead.', 409)
        return insertUser(username, hash, true)
      })
    },

    async addUser(username: string, password: string) {
      const hash = await hashPassword(password)
      if (findByName(username)) throw new AuthError('That name is already taken.', 409)
      return insertUser(username, hash, false)
    },

    async signIn(username: string, password: string, address: string) {
      const key = `${address} ${username.toLowerCase()}`
      if (failedTooOften(key)) throw new AuthError('Too many attempts. Wait 15 minutes and try again.', 429)
      const row = findByName(username)
      // Count before the slow check, so parallel guesses cannot slip past the limit.
      countFailure(key)
      if (!await verifyPassword(password, row?.password_hash ?? await decoy) || !row) throw new AuthError('That name or password is not right.', 401)
      attempts.delete(key)
      return toUser(row)
    },

    async checkPassword(user: User, password: string) {
      await this.signIn(user.username, password, 'password check').catch(error => {
        throw error instanceof AuthError && error.statusCode === 401 ? new AuthError('Your current password is not right.', 400) : error
      })
    },

    async changePassword(user: User, current: string, next: string, keepToken: string) {
      await this.checkPassword(user, current)
      const hash = await hashPassword(next)
      transaction(db, () => {
        db.prepare('UPDATE users SET password_hash = ?, reset_hash = NULL, reset_expires = NULL WHERE id = ?').run(hash, user.id)
        db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(user.id, hashToken(keepToken))
      })
      cancelPhoneCodes(user.id)
    },

    /** A new code replaces the person's earlier one. */
    createPhoneCode(user: User) {
      cancelPhoneCodes(user.id)
      const code = randomBytes(32).toString('base64url')
      phoneCodes.set(hashToken(code), { userId: user.id, expiresAt: Date.now() + PHONE_CODE_LIFE })
      return code
    },

    usePhoneCode(code: string): User {
      const hash = hashToken(code)
      const found = phoneCodes.get(hash)
      phoneCodes.delete(hash)
      const row = found && found.expiresAt > Date.now() ? db.prepare('SELECT * FROM users WHERE id = ?').get(found.userId) as UserRow | undefined : undefined
      if (!row) throw new AuthError('This code was already used or has run out. Show a new one in Settings and scan it again.', 401)
      return toUser(row)
    },

    createSession(user: User) {
      const token = randomBytes(32).toString('base64url')
      db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now())
      db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(hashToken(token), user.id, Date.now() + SESSION_DAYS * DAY)
      return token
    },

    userForToken(token: string | undefined): User | null {
      if (!token) return null
      const row = db.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE token_hash = ? AND expires_at > ?').get(hashToken(token), Date.now()) as UserRow | undefined
      return row ? toUser(row) : null
    },

    endSession(token: string | undefined) {
      if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token))
    },

    listUsers: () => (db.prepare('SELECT * FROM users ORDER BY id').all() as UserRow[]).map(toUser),
    removeUser: (id: number) => db.prepare('DELETE FROM users WHERE id = ? AND is_admin = 0').run(id).changes > 0,
  }
}

export type Auth = ReturnType<typeof createAuth>
