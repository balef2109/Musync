import { mkdir, readdir, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { PeopleFolders } from '../../src/types.ts'

/** A library: the shared one, or the folder of one person, which must stay inside their own profile. */
export type Root = { ownerId: number | null; dir: string; within?: string }

const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode })
const code = (error: unknown) => (error as NodeJS.ErrnoException)?.code
const isInside = (folder: string, parent: string) => folder === parent || folder.startsWith(parent + path.sep)

/** Use in a query on `tracks`, with the person's ID given twice. */
export const VISIBLE = '(tracks.owner_id = ? OR (tracks.owner_id IS NULL AND (SELECT shared_library FROM users WHERE id = ?) = 1))'

/** Knows which folder every song belongs to.
 *  Shared songs are stored by their path in the music folder. A person's own are stored as "@<their ID>/<path>",
 *  which cannot be mistaken for a shared path because scanning skips names that start with "@". */
export function createRoots(db: DatabaseSync, musicDir: string, peopleDir: string) {
  const folderOf = (ownerId: number) => (db.prepare('SELECT folder FROM users WHERE id = ?').get(ownerId) as { folder: string | null } | undefined)?.folder ?? null
  const rootOf = (ownerId: number | null): Root | null => {
    if (ownerId === null) return { ownerId, dir: musicDir }
    const folder = folderOf(ownerId)
    return folder === null ? null : { ownerId, dir: path.join(peopleDir, folder), within: path.join(peopleDir, folder.split(path.sep)[0]) }
  }
  const prefix = (ownerId: number | null) => ownerId === null ? '' : `@${ownerId}${path.sep}`
  const split = (stored: string) => {
    const own = stored.match(/^@(\d+)[\\/](.+)$/s)
    return own ? { root: rootOf(Number(own[1])), relative: own[2] } : { root: rootOf(null), relative: stored }
  }
  /** The real folder of a library. A person's own must really be inside their profile, whatever links they have made there. */
  const realRoot = async (root: Root) => {
    const real = await realpath(root.dir)
    if (root.within) {
      const profile = await realpath(root.within)
      if (path.dirname(profile) !== await realpath(peopleDir) || !isInside(real, profile)) throw fail('That folder is outside your NAS profile.', 403)
    }
    return real
  }
  /** One name for a folder, however it was reached, so two libraries can never hold the same one. */
  const identity = (folder: string) => stat(folder, { bigint: true }).then(found => `${found.dev}:${found.ino}`, () => null)

  const isHidden = (name: string) => /^[.@#]/.test(name)
  const notAllowed = (error: unknown) => ['EACCES', 'EROFS', 'EPERM'].includes(code(error) ?? '')
  const NO_PERMISSION = 'Musync is not allowed to open that folder. In File Station, give the NAS user that Musync runs as permission for it.'

  /** Find a folder inside `top`, refusing links that lead out of it. */
  const resolve = async (top: string, folder: string) => {
    const parts = folder.split(/[\\/]/).filter(Boolean)
    // eslint-disable-next-line no-control-regex
    if (parts.some(part => isHidden(part) || /[\x00-\x1f]/.test(part))) throw fail('Choose a folder whose name does not start with a dot, @ or #.')
    const real = await realpath(path.join(top, ...parts)).catch(error => { throw notAllowed(error) ? fail(NO_PERMISSION, 403) : fail('That folder was not found.', 404) })
    if (!isInside(real, top)) throw fail('That folder leads to a place outside this one, so it cannot be used.', 403)
    if (!(await stat(real)).isDirectory()) throw fail('That is not a folder.')
    return { real, relative: path.relative(top, real) }
  }
  const list = async (real: string) => {
    const entries = await readdir(real, { withFileTypes: true }).catch(() => { throw fail(NO_PERMISSION, 403) })
    return entries.filter(entry => entry.isDirectory() && !isHidden(entry.name)).map(entry => entry.name).sort((a, b) => a.localeCompare(b))
  }
  const makeFolder = async (parent: string, name: string) => {
    if (!name.trim() || isHidden(name) || /[<>:"\\/|?*]/.test(name)) throw fail('That folder name cannot be used.')
    await mkdir(path.join(parent, name)).catch(error => {
      if (code(error) === 'EEXIST') throw fail('A folder with that name already exists. Choose it from the list instead.', 409)
      if (notAllowed(error)) throw fail('Musync is not allowed to create folders there.', 403)
      throw error
    })
  }
  const isConnected = () => stat(peopleDir).then(found => found.isDirectory(), () => false)
  const peopleTop = () => realpath(peopleDir).catch(() => { throw fail('The folder with NAS profiles is not connected yet.', 409) })
  const profileOf = async (userId: number) => {
    const { profile } = db.prepare('SELECT profile FROM users WHERE id = ?').get(userId) as { profile: string | null }
    if (profile === null) throw fail('The owner of this Musync has not connected your NAS profile yet.', 409)
    const { real, relative } = await resolve(await peopleTop(), profile)
    if (relative !== profile) throw fail('Your NAS profile has moved. Ask the owner of this Musync to choose it again.', 409)
    return { profile, real }
  }

  return {
    rootOf,
    prefix,
    identity,
    realRoot,
    all: (): Root[] => [null, ...(db.prepare('SELECT id FROM users WHERE folder IS NOT NULL ORDER BY id').all() as { id: number }[]).map(user => user.id)].map(id => rootOf(id)!),

    /** Where a song should be. For reading or changing a file on someone's behalf, use `locate`. */
    absolute(stored: string) {
      const { root, relative } = split(stored)
      return path.join(root?.dir ?? path.join(peopleDir, '.not-linked'), relative)
    },

    /** The real location of a song, refusing anything that leads outside its own library. */
    async locate(stored: string) {
      const { root, relative } = split(stored)
      if (!root) throw Object.assign(new Error('That folder is no longer linked.'), { code: 'ENOENT' })
      const real = await realRoot(root)
      const file = await realpath(path.join(real, relative))
      if (!file.startsWith(real + path.sep)) throw fail('That file is outside the music folder, so it was left alone.', 403)
      return file
    },

    /** The NAS profiles, for the owner to match people with. What is inside them is not shown. */
    async profiles(): Promise<PeopleFolders> {
      if (!await isConnected()) return { available: false, path: '', folders: [] }
      return { available: true, path: '', folders: await list(await peopleTop()) }
    },

    /** Match a person with their NAS profile, or with none, and choose whether they see the shared library. Their music folder is theirs to pick. */
    async setProfile(userId: number, profile: string | null, shared: boolean, create = false) {
      const user = db.prepare('SELECT is_admin, profile FROM users WHERE id = ?').get(userId) as { is_admin: number; profile: string | null } | undefined
      if (!user) throw fail('That account was not found.', 404)
      if (user.is_admin) throw fail('Your library is the shared one. Change its folder under Import music.', 409)
      let name: string | null = null
      if (profile !== null) {
        const top = await peopleTop()
        if (create) await makeFolder(top, profile)
        const { real, relative } = await resolve(top, profile)
        if (!relative || relative.includes(path.sep)) throw fail('Choose one of the profiles in the list.')
        if (await identity(real) === await identity(musicDir)) throw fail('That is your shared music folder. Choose another one.', 409)
        name = relative
      }
      // From here on nothing waits, so two changes made at the same moment cannot both pass.
      const other = name === null ? undefined : db.prepare('SELECT username FROM users WHERE profile = ? AND id <> ?').get(name, userId) as { username: string } | undefined
      if (other) throw fail(`${other.username} already uses that profile. Each person needs their own.`, 409)
      db.prepare('UPDATE users SET profile = ?, shared_library = ? WHERE id = ?').run(name, Number(shared || name === null), userId)
      if (name !== user.profile) this.unlink(userId)
    },

    /** The folders in someone's own profile. Paths start at the profile. */
    async browseOwn(userId: number, folder: string): Promise<PeopleFolders> {
      if (!await isConnected()) return { available: false, path: '', folders: [] }
      const { real, relative } = await resolve((await profileOf(userId)).real, folder)
      return { available: true, path: relative.split(path.sep).join('/'), folders: await list(real) }
    },

    /** Link a person to a music folder in their own profile. An empty path is the profile itself. */
    async linkOwn(userId: number, folder: string, create = false) {
      const { profile, real: top } = await profileOf(userId)
      if (create) await makeFolder((await resolve(top, path.dirname(folder) === '.' ? '' : path.dirname(folder))).real, path.basename(folder))
      const { real, relative } = await resolve(top, folder)
      if (await identity(real) === await identity(musicDir)) throw fail('That is the shared music folder. Choose another one.', 409)
      await list(real)
      const linked = path.join(profile, relative)
      const current = db.prepare('SELECT profile FROM users WHERE id = ?').get(userId) as { profile: string | null } | undefined
      if (current?.profile !== profile) throw fail('Your NAS profile was just changed. Try again.', 409)
      // Songs from an earlier folder wait, and come back if the next scan finds them in the new one.
      if (linked !== folderOf(userId)) this.unlink(userId)
      db.prepare('UPDATE users SET folder = ? WHERE id = ?').run(linked, userId)
    },

    /** Stop using a person's folder. Their files, and what Musync knows about them, are kept. */
    unlink(userId: number) {
      db.prepare('UPDATE users SET folder = NULL WHERE id = ?').run(userId)
      db.prepare('UPDATE tracks SET missing = 1 WHERE owner_id = ?').run(userId)
    },
  }
}

export type Roots = ReturnType<typeof createRoots>
