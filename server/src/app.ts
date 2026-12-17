import { constants, createWriteStream } from 'node:fs'
import { access, link, mkdir, realpath, unlink } from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import compress from '@fastify/compress'
import cookie from '@fastify/cookie'
import multipart from '@fastify/multipart'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify'
import type { Playlist, ServerStatus } from '../../src/types.ts'
import { createAuth, SESSION_DAYS, type User } from './auth.ts'
import { createCompose } from './compose.ts'
import type { Config } from './config.ts'
import { createCoverStore } from './covers.ts'
import { openDatabase, readServerId } from './db.ts'
import { createMusicFiles } from './files.ts'
import { createLibrary, tagNames, type TrackEdit } from './library.ts'
import { createPersonal } from './personal.ts'
import { createRoots } from './roots.ts'
import { createTagger } from './tagger.ts'
import { audioExtensions, createScanner } from './scanner.ts'

declare module 'fastify' {
  interface FastifyRequest { user: User }
  interface FastifyContextConfig { open?: boolean; admin?: boolean; manages?: boolean }
}

const COOKIE = 'musync_session'
const UPLOAD_FOLDER = 'Musync uploads'
const audioTypes: Record<string, string> = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.wav': 'audio/wav' }

const id = { type: 'string', minLength: 1, maxLength: 100 } as const
const idList = { type: 'array', maxItems: 100_000, items: id } as const
const object = (properties: Record<string, unknown>, required = Object.keys(properties)) => ({ type: 'object', properties, required, additionalProperties: false })
const password = { type: 'string', minLength: 8, maxLength: 200 }
const credentials = object({ username: { type: 'string', minLength: 1, maxLength: 40, pattern: '^\\S(.*\\S)?$' }, password })
type Credentials = { username: string; password: string }

export async function createApp(config: Config, { logger = true, autoTag = true, fetchJson }: { logger?: boolean; autoTag?: boolean; fetchJson?: typeof fetch } = {}) {
  const app = Fastify({ logger: logger && { level: 'info' }, logController: new Fastify.LogController({ disableRequestLogging: true }), bodyLimit: 30 * 1024 * 1024 })
  const db = openDatabase(config.dataDir)
  const serverId = readServerId(db)
  const auth = createAuth(db, config.resetFile)
  const roots = createRoots(db, config.musicDir, config.peopleDir)
  const covers = createCoverStore(config.dataDir)
  await mkdir(covers.directory, { recursive: true })
  const library = createLibrary(db, covers, createMusicFiles(roots))
  const personal = createPersonal(db)
  const compose = createCompose(config.composeHandle)
  const tagger = createTagger(db, roots, library.findsGenres, (error, file) => app.log.warn({ file, reason: error instanceof Error ? error.message : String(error) }, 'Could not work out song details'), fetchJson)
  const scanner = createScanner(db, covers, roots, (error, file) => app.log.warn({ file, reason: error instanceof Error ? error.message : String(error) }, 'Could not read music'), () => { if (autoTag) void tagger.start() })
  app.addHook('onClose', async () => { await scanner.stop(); await tagger.stop(); compose.close(); db.close() })

  await app.register(cookie)
  await app.register(compress, { customTypes: /^(text\/|application\/(json|javascript)|image\/svg)/ })
  await app.register(multipart, { limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 1 } })
  await app.register(fastifyStatic, { root: config.webDir, index: ['index.html'], setHeaders: (response, file) => {
    response.header('Cache-Control', file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache')
  } })

  /** The owner looks after the shared library, and people with a folder of their own look after that. */
  const manages = (user: User) => user.isAdmin || user.folder !== null
  const ownRoot = (user: User) => manages(user) ? roots.rootOf(user.isAdmin ? null : user.id) : null

  app.decorateRequest('user')
  app.addHook('onRequest', async (request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    reply.header('Referrer-Policy', 'same-origin')
    if (!request.url.startsWith('/api/')) return
    // Other sites cannot add this header, so they cannot act with someone's signed-in browser.
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.headers['x-musync'] !== '1') return reply.code(403).send({ message: 'This request did not come from Musync.' })
    if (request.routeOptions.config.open) return
    const user = auth.userForToken(request.cookies[COOKIE])
    if (!user) return reply.code(401).send({ message: 'Sign in to continue.' })
    if (request.routeOptions.config.admin && !user.isAdmin) return reply.code(403).send({ message: 'Only the owner of this Musync can do that.' })
    if (request.routeOptions.config.manages && !manages(user)) return reply.code(403).send({ message: 'You can only listen in this library. Ask the owner of this Musync for your own music folder.' })
    request.user = user
  })

  const startSession = (request: FastifyRequest, reply: FastifyReply, user: User) => {
    reply.setCookie(COOKIE, auth.createSession(user), {
      path: '/', httpOnly: true, sameSite: 'lax', maxAge: SESSION_DAYS * 24 * 60 * 60,
      secure: request.protocol === 'https' || request.headers['x-forwarded-proto'] === 'https',
    })
    return user
  }

  const open = { config: { open: true } }
  const admin = { config: { admin: true } }
  const manager = { config: { manages: true } }

  app.get('/api/status', open, async (request, reply): Promise<ServerStatus> => {
    reply.header('Cache-Control', 'no-store')
    return { app: 'musync', serverId, needsSetup: auth.needsSetup(), user: auth.userForToken(request.cookies[COOKIE]) }
  })
  app.post<{ Body: Credentials }>('/api/setup', { ...open, schema: { body: credentials } }, async (request, reply) =>
{
    const user = startSession(request, reply, await auth.setUp(request.body.username, request.body.password))
    reply.header('Cache-Control', 'no-store')
    return { user, recoveryKey: auth.firstRecoveryKey(user) }
  })
  app.post<{ Body: Credentials & { code: string } }>('/api/recover', { ...open, schema: { body: object({ username: { type: 'string', maxLength: 40 }, code: { type: 'string', minLength: 1, maxLength: 250 }, password }) } }, async (request, reply) => {
    const recovered = await auth.recover(request.body.username.trim(), request.body.code, request.body.password, request.ip)
    startSession(request, reply, recovered.user)
    reply.header('Cache-Control', 'no-store')
    return recovered
  })
  app.get('/api/recovery-key', admin, async request => ({ createdAt: auth.recoveryKeyCreatedAt(request.user.id) }))
  app.post<{ Body: { password: string } }>('/api/recovery-key', { ...admin, schema: { body: object({ password: { type: 'string', maxLength: 200 } }) } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    return { recoveryKey: await auth.replaceRecoveryKey(request.user, request.body.password) }
  })
  app.post<{ Body: Credentials }>('/api/sign-in', { ...open, schema: { body: object({ username: { type: 'string', maxLength: 40 }, password: { type: 'string', maxLength: 200 } }) } }, async (request, reply) =>
    startSession(request, reply, await auth.signIn(request.body.username.trim(), request.body.password, request.ip)))
  app.post('/api/phone-code', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    return { code: auth.createPhoneCode(request.user) }
  })
  app.post<{ Body: { code: string } }>('/api/phone-code/use', { ...open, schema: { body: object({ code: { type: 'string', maxLength: 100 } }) } }, async (request, reply) =>
    startSession(request, reply, auth.usePhoneCode(request.body.code)))
  app.post('/api/sign-out', async (request, reply) => {
    auth.endSession(request.cookies[COOKIE])
    return reply.clearCookie(COOKIE, { path: '/' }).code(204).send()
  })
  app.post<{ Body: { current: string; next: string } }>('/api/password', { schema: { body: object({ current: { type: 'string', maxLength: 200 }, next: password }) } }, async (request, reply) => {
    await auth.changePassword(request.user, request.body.current, request.body.next, request.cookies[COOKIE]!)
    return reply.code(204).send()
  })

  app.get('/api/users', admin, async () => auth.listUsers())
  app.post<{ Body: Credentials }>('/api/users', { ...admin, schema: { body: credentials } }, async request => auth.addUser(request.body.username, request.body.password))
  app.delete<{ Params: { id: number } }>('/api/users/:id', { ...admin, schema: { params: object({ id: { type: 'integer' } }) } }, async (request, reply) =>
    auth.removeUser(request.params.id) ? reply.code(204).send() : reply.code(404).send({ message: 'That account was not found.' }))

  const userId = { params: object({ id: { type: 'integer' } }) }
  app.post<{ Params: { id: number } }>('/api/users/:id/reset-code', { ...admin, schema: userId }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    return { code: auth.createResetCode(request.params.id) }
  })
  const person = (id: number) => auth.listUsers().find(user => user.id === id)!
  app.get('/api/nas-profiles', admin, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
    return roots.profiles()
  })
  app.put<{ Params: { id: number }; Body: { profile: string | null; shared: boolean; create?: boolean } }>('/api/users/:id/profile', { ...admin, schema: { ...userId, body: object({ profile: { type: ['string', 'null'], maxLength: 200 }, shared: { type: 'boolean' }, create: { type: 'boolean' } }, ['profile', 'shared']) } }, async request => {
    await roots.setProfile(request.params.id, request.body.profile, request.body.shared, request.body.create)
    void scanner.scanNew()
    return person(request.params.id)
  })
  // These always act on the profile of the person asking, so there is no way to name someone else's.
  app.get<{ Querystring: { in?: string } }>('/api/my-folder', { schema: { querystring: object({ in: { type: 'string', maxLength: 1000 } }, []) } }, async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    return roots.browseOwn(request.user.id, request.query.in ?? '')
  })
  app.put<{ Body: { folder: string | null; create?: boolean } }>('/api/my-folder', { schema: { body: object({ folder: { type: ['string', 'null'], maxLength: 1000 }, create: { type: 'boolean' } }, ['folder']) } }, async request => {
    if (request.body.folder === null) roots.unlink(request.user.id)
    else await roots.linkOwn(request.user.id, request.body.folder, request.body.create)
    void scanner.scanNew()
    return person(request.user.id)
  })

  /** Whether this person could add to the folder they look after. */
  const isWritable = (user: User) => { const root = ownRoot(user); return root ? access(root.dir, constants.W_OK).then(() => true, () => false) : false }
  app.get('/api/library', async (request, reply) => {
    reply.header('Cache-Control', 'private, no-cache')
    return { tracks: library.list(request.user), personal: personal.load(request.user.id) }
  })
  app.get('/api/library/status', async ({ user }, reply) => {
    reply.header('Cache-Control', 'no-store')
    // A person's own folder comes first, so its problems are the ones they hear about.
    const seen = [...(user.folder !== null ? [user.id] : []), ...(user.isAdmin || user.sharedLibrary ? [null] : [])]
    return { ...scanner.statusFor(seen), songs: library.count(user), manages: manages(user), writable: await isWritable(user), writeTags: library.writesTags(user), findGenres: library.findsGenres(), tagging: tagger.status }
  })
  app.post('/api/library/scan', manager, async (_request, reply) => {
    void scanner.scan()
    return reply.code(204).send()
  })

  app.get('/api/library/folder', admin, async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
    return compose.current()
  })
  app.put<{ Body: { folder: string } }>('/api/library/folder', { ...admin, schema: { body: object({ folder: { type: 'string', minLength: 1, maxLength: 1000 } }) } }, async request => compose.change(request.body.folder))

  const tagSchema = Object.fromEntries(tagNames.map(name => [name, { type: 'string', maxLength: name === 'lyrics' || name === 'notes' ? 100_000 : 1000 }]))
  app.patch<{ Body: TrackEdit[] }>('/api/tracks', { ...manager, schema: { body: { type: 'array', maxItems: 5000, items: object({ ids: idList, changes: object({ ...tagSchema, cover: { type: 'string' } }, []) }) } } }, async request => library.edit(request.body, request.user))
  app.get<{ Params: { id: string } }>('/api/tracks/:id', async (request, reply) => library.find(request.params.id, request.user) ?? reply.code(404).send({ message: 'That song was not found.' }))
  app.get<{ Params: { id: string } }>('/api/tracks/:id/stream', { compress: false }, async (request, reply) => {
    const stored = library.pathFor(request.params.id, request.user)
    const file = stored && await roots.locate(stored).catch(() => null)
    if (!file) return reply.code(404).send({ message: 'That song was not found.' })
    reply.type(audioTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream')
    reply.header('Cache-Control', 'private, no-cache')
    return reply.sendFile(path.basename(file), path.dirname(file), { dotfiles: 'allow', cacheControl: false })
  })
  app.get<{ Params: { name: string } }>('/api/covers/:name', { schema: { params: object({ name: { type: 'string', pattern: '^[0-9a-f]{40}\\.(jpg|png|gif|webp)$' } }) } }, async (request, reply) => {
    reply.header('Cache-Control', 'private, max-age=31536000, immutable')
    return reply.sendFile(request.params.name, covers.directory, { cacheControl: false })
  })

  app.put<{ Body: { writeTags?: boolean; findGenres?: boolean } }>('/api/library/settings', { ...manager, schema: { body: { ...object({ writeTags: { type: 'boolean' }, findGenres: { type: 'boolean' } }, []), minProperties: 1 } } }, async (request, reply) => {
    if (request.body.findGenres !== undefined && !request.user.isAdmin) return reply.code(403).send({ message: 'Only the owner of this Musync can do that.' })
    if (request.body.writeTags && !await isWritable(request.user)) return reply.code(409).send({ message: 'Musync can only read the music folder, so it cannot change files in it.' })
    if (request.body.writeTags !== undefined) library.setWritesTags(request.user, request.body.writeTags)
    if (request.body.findGenres !== undefined) library.setFindsGenres(request.body.findGenres)
    if (request.body.findGenres && autoTag) void tagger.start()
    return reply.code(204).send()
  })
  app.post<{ Body: { trackIds: string[] } }>('/api/tracks/delete', { ...manager, schema: { body: object({ trackIds: idList }) } }, async request => library.deleteFiles(request.body.trackIds, request.user))
  app.post<{ Body: { keep: string; others: string[]; how: 'delete' | 'hide' } }>('/api/tracks/merge', { ...manager, schema: { body: object({ keep: id, others: idList, how: { enum: ['delete', 'hide'] } }) } }, async request => library.merge(request.body.keep, request.body.others, request.body.how, request.user))
  app.put<{ Params: { id: string }; Body: { rating: number } }>('/api/ratings/:id', { schema: { body: object({ rating: { type: 'integer', minimum: 0, maximum: 5 } }) } }, async (request, reply) => {
    personal.rate(request.user.id, request.params.id, request.body.rating)
    return reply.code(204).send()
  })

  app.post('/api/tracks', manager, async (request, reply) => {
    const upload = await request.file()
    if (!upload) return reply.code(400).send({ message: 'Choose a music file to upload.' })
    const { name, ext } = path.parse(path.basename(upload.filename.replaceAll('\\', '/')))
    // eslint-disable-next-line no-control-regex
    const safeName = name.replace(/[\x00-\x1f<>:"/\\|?*]/g, '_').replace(/^[.@#\s]+/, '').slice(0, 120).trim() || 'Song'
    const extension = ext.toLowerCase()
    if (!audioExtensions.has(extension)) return reply.code(415).send({ message: 'Musync cannot play that kind of file.' })
    const root = await roots.realRoot(ownRoot(request.user)!)
    const folder = path.join(root, UPLOAD_FOLDER)
    const temporary = path.join(folder, `.upload-${process.pid}-${Math.random().toString(36).slice(2)}`)
    try {
      await mkdir(folder, { recursive: true })
      if (await realpath(folder) !== folder) return await reply.code(403).send({ message: `“${UPLOAD_FOLDER}” leads to another folder, so nothing was added.` })
      await pipeline(upload.file, createWriteStream(temporary, { flags: 'wx' }))
      if (upload.file.truncated) return await reply.code(413).send({ message: 'That file is too large.' })
      // Linking fails if the name is taken, so an upload can never replace a song.
      for (let copy = 1; ; copy += 1) {
        const target = path.join(folder, `${safeName}${copy > 1 ? ` (${copy})` : ''}${extension}`)
        try { await link(temporary, target); break } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
        }
      }
    } catch (error) {
      if (['EACCES', 'EROFS', 'EPERM'].includes((error as NodeJS.ErrnoException).code ?? '')) return reply.code(403).send({ message: 'Musync can only read the music folder, so it cannot add songs to it.' })
      throw error
    } finally {
      await unlink(temporary).catch(() => undefined)
    }
    // Sent last, so nothing temporary is left once the app hears back.
    return reply.code(204).send()
  })
  /** Uploaded songs are picked up by a scan once the whole batch has arrived. */
  app.post('/api/tracks/added', manager, async (_request, reply) => {
    await scanner.scanNew()
    return reply.code(204).send()
  })

  app.put<{ Params: { id: string } }>('/api/favorites/:id', async (request, reply) => { personal.setFavorite(request.user.id, request.params.id, true); return reply.code(204).send() })
  app.delete<{ Params: { id: string } }>('/api/favorites/:id', async (request, reply) => { personal.setFavorite(request.user.id, request.params.id, false); return reply.code(204).send() })
  app.put<{ Params: { id: string }; Body: Omit<Playlist, 'id'> }>('/api/playlists/:id', { schema: { params: object({ id }), body: object({ name: { type: 'string', minLength: 1, maxLength: 200 }, trackIds: idList, rules: { type: 'object', additionalProperties: true } }, ['name', 'trackIds']) } }, async (request, reply) => {
    if (request.body.rules && JSON.stringify(request.body.rules).length > 20_000) return reply.code(400).send({ message: 'Those playlist rules are too long.' })
    personal.savePlaylist(request.user.id, { id: request.params.id, ...request.body })
    return reply.code(204).send()
  })
  app.delete<{ Params: { id: string } }>('/api/playlists/:id', async (request, reply) => { personal.deletePlaylist(request.user.id, request.params.id); return reply.code(204).send() })
  app.post<{ Body: { trackId: string; kind: 'play' | 'skip' } }>('/api/plays', { schema: { body: object({ trackId: id, kind: { enum: ['play', 'skip'] } }) } }, async (request, reply) => {
    personal.recordPlay(request.user.id, request.body.trackId, request.body.kind)
    return reply.code(204).send()
  })
  app.post<{ Body: { trackIds: string[] } }>('/api/hidden', { schema: { body: object({ trackIds: idList }) } }, async (request, reply) => { personal.hide(request.user.id, request.body.trackIds); return reply.code(204).send() })
  app.get('/api/hidden', async (request, reply) => { reply.header('Cache-Control', 'no-store'); return library.hidden(request.user) })
  app.post<{ Body: { trackIds: string[] } }>('/api/hidden/restore', { schema: { body: object({ trackIds: idList }) } }, async (request, reply) => { personal.unhide(request.user.id, request.body.trackIds); return reply.code(204).send() })
  app.delete('/api/hidden', async (request, reply) => { personal.unhideAll(request.user.id); return reply.code(204).send() })

  app.setErrorHandler((error: Error & { statusCode?: number; validation?: unknown }, request, reply) => {
    const status = error.statusCode ?? 500
    if (status >= 500) request.log.error(error)
    const message = error.validation ? (/password|next/.test(error.message) ? 'Use a password of at least 8 characters.' : 'Musync could not use those details.')
      : status >= 500 ? 'Something went wrong on the Musync server.' : error.message
    return reply.code(status).send({ message })
  })

  return { app, scanner, tagger }
}
