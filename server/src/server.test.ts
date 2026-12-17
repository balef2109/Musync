import { chmod, mkdir, mkdtemp, readdir, readFile, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PersonalData, Track } from '../../src/types.ts'
import { readMp3Tags, writeMp3Tags, type AudioTags } from '../../src/lib/tags.ts'
import { createApp } from './app.ts'

type Server = Awaited<ReturnType<typeof createApp>>
type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

let seed = 1
async function song(tags: AudioTags) {
  const frames = new Uint8Array(417 * 60)
  for (let i = 0; i < 60; i += 1) frames.set([0xff, 0xfb, 0x90, 0x64, seed, seed >> 8], i * 417)
  seed += 1
  return Buffer.from(await (await writeMp3Tags(new Blob([frames]), tags)).arrayBuffer())
}

let root: string
let music: string
let server: Server
let cookie: string
let autoTag = false
let fetchJson: typeof fetch | undefined

const start = async () => { server = await createApp({ musicDir: music, peopleDir: path.join(root, 'people'), resetFile: path.join(root, 'reset-code.txt'), dataDir: path.join(root, 'data'), webDir: path.join(root, 'web'), port: 0, host: '', scanMinutes: 0, composeHandle: null }, { logger: false, autoTag, fetchJson }) }
const call = (method: Method, url: string, payload?: unknown, as = cookie, headers: Record<string, string> = {}) =>
  server.app.inject({ method, url, payload: payload as object, headers: { 'x-musync': '1', ...(as && { cookie: as }), ...headers } })
const library = async (as = cookie) => (await call('GET', '/api/library', undefined, as)).json() as { tracks: Track[]; personal: PersonalData }
const signIn = async (username: string, password: string) => {
  const response = await call('POST', '/api/sign-in', { username, password }, '')
  return `${response.cookies[0]?.name}=${response.cookies[0]?.value}`
}
const add = async (file: string, tags: AudioTags) => {
  await mkdir(path.dirname(path.join(music, file)), { recursive: true })
  await writeFile(path.join(music, file), await song(tags))
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'musync-'))
  music = path.join(root, 'music')
  await mkdir(path.join(root, 'web'))
  await writeFile(path.join(root, 'web/index.html'), '<title>musync</title>')
  await add('Ann/Alpha/01.mp3', { title: 'Zebra', artist: 'Ann', album: 'Alpha', trackNumber: '1', trackCount: '2', year: '2019-12-15', lyrics: 'la la', cover: png })
  await add('Ann/Alpha/02.mp3', { title: 'Apple', artist: 'Ann', album: 'Alpha', trackNumber: '2' })
  await add('loose_song.mp3', {})
  await add('@eaDir/hidden.mp3', { title: 'System file' })
  await add('#recycle/deleted.mp3', { title: 'Deleted' })
  await start()
  const response = await call('POST', '/api/setup', { username: 'Owner', password: 'correct horse' }, '')
  cookie = `${response.cookies[0].name}=${response.cookies[0].value}`
  await server.scanner.scan()
})
afterEach(async () => { autoTag = false; fetchJson = undefined; await server.app.close(); await rm(root, { recursive: true, force: true }) })

describe('accounts', () => {
  it('allows setup only once and keeps everything else behind sign-in', async () => {
    expect((await call('POST', '/api/setup', { username: 'Intruder', password: 'password1' }, '')).statusCode).toBe(409)
    const [track] = (await library()).tracks
    for (const url of ['/api/library', '/api/library/status', '/api/users', track.audioUrl!, `/api/tracks/${track.id}`, '/api/covers/' + '0'.repeat(40) + '.png']) {
      expect((await call('GET', url, undefined, '')).statusCode, url).toBe(401)
    }
    expect((await call('GET', '/', undefined, '')).body).toContain('musync')
  })
  it('keeps the same server ID after a restart', async () => {
    const serverId = async () => (await call('GET', '/api/status', undefined, '')).json().serverId as string
    const first = await serverId()
    expect(first).toMatch(/^[0-9a-f-]{36}$/)
    await server.app.close()
    await start()
    expect(await serverId()).toBe(first)
  })
  it('signs a phone in with a code that works once', async () => {
    const newCode = async () => (await call('POST', '/api/phone-code')).json().code as string
    const connect = (code: string) => call('POST', '/api/phone-code/use', { code }, '')
    expect((await call('POST', '/api/phone-code', undefined, '')).statusCode).toBe(401)
    const replaced = await newCode()
    const code = await newCode()
    expect((await connect(replaced)).statusCode).toBe(401)
    const response = await connect(code)
    expect(response.json().username).toBe('Owner')
    expect((await library(`${response.cookies[0].name}=${response.cookies[0].value}`)).tracks).toHaveLength(3)
    expect((await connect(code)).statusCode).toBe(401)

    const beforeChange = await newCode()
    await call('POST', '/api/password', { current: 'correct horse', next: 'new password' })
    expect((await connect(beforeChange)).statusCode).toBe(401)

    const late = await newCode()
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 5 * 60 * 1000 + 1)
    try { expect((await connect(late)).statusCode).toBe(401) } finally { clock.mockRestore() }
  })
  it('serves app files added by an update while running', async () => {
    await mkdir(path.join(root, 'web/assets'))
    await writeFile(path.join(root, 'web/assets/new.js'), 'new')
    expect((await call('GET', '/assets/new.js', undefined, '')).body).toBe('new')
    expect((await call('GET', '/assets/missing.js', undefined, '')).statusCode).toBe(404)
    expect((await call('GET', '/../data/musync.db', undefined, '')).statusCode).toBeGreaterThanOrEqual(400)
  })
  it('lets only the owner change the music folder', async () => {
    await call('POST', '/api/users', { username: 'Friend', password: 'friend password' })
    const friend = await signIn('Friend', 'friend password')
    for (const method of ['GET', 'PUT'] as const) expect((await call(method, '/api/library/folder', method === 'PUT' ? { folder: '/volume1/a' } : undefined, friend)).statusCode).toBe(403)
    expect((await call('PUT', '/api/library/folder', { folder: '/volume1/a' })).json()).toMatchObject({ saved: false, line: '- "/volume1/a:/music:ro"' })
    const refused = await call('PUT', '/api/library/folder', { folder: 'music' })
    expect([refused.statusCode, refused.json().message]).toEqual([400, expect.stringContaining('full path')])
  })
  it('counts only hidden songs that are still in the folder', async () => {
    const { tracks } = await library()
    await call('POST', '/api/hidden', { trackIds: tracks.map(track => track.id) })
    expect((await library()).personal.hiddenCount).toBe(tracks.length)
    await rm(path.join(music, 'loose_song.mp3'))
    await server.scanner.scan()
    expect((await library()).personal.hiddenCount).toBe(tracks.length - 1)
  })
  it('rejects changes that did not come from the app', async () => {
    const response = await server.app.inject({ method: 'DELETE', url: '/api/hidden', headers: { cookie } })
    expect(response.statusCode).toBe(403)
  })
  it('limits password guessing, even in parallel', async () => {
    const guesses = await Promise.all(Array.from({ length: 14 }, () => call('POST', '/api/sign-in', { username: 'owner', password: 'wrong' }, '')))
    expect(guesses.filter(guess => guess.statusCode === 401)).toHaveLength(10)
    expect(guesses.filter(guess => guess.statusCode === 429)).toHaveLength(4)
  })
  it('signs out, changes passwords and ends other sessions', async () => {
    const other = await signIn('owner', 'correct horse')
    expect((await call('POST', '/api/password', { current: 'nope', next: 'new password' })).statusCode).toBe(400)
    expect((await call('POST', '/api/password', { current: 'correct horse', next: 'short' })).json().message).toContain('8 characters')
    expect((await call('POST', '/api/password', { current: 'correct horse', next: 'new password' })).statusCode).toBe(204)
    expect((await call('GET', '/api/library', undefined, other)).statusCode).toBe(401)
    expect((await call('GET', '/api/library')).statusCode).toBe(200)
    await call('POST', '/api/sign-out')
    expect((await call('GET', '/api/library')).statusCode).toBe(401)
  })
  it('gives each person their own data, and only the owner manages people', async () => {
    const friend = (await call('POST', '/api/users', { username: 'Friend', password: 'friend pass' })).json()
    const friendCookie = await signIn('friend', 'friend pass')
    const [track] = (await library()).tracks
    await call('PUT', `/api/favorites/${track.id}`)
    await call('PUT', '/api/playlists/p1', { name: 'Mine', trackIds: [track.id] })
    await call('POST', '/api/plays', { trackId: track.id, kind: 'play' })
    await call('POST', '/api/plays', { trackId: track.id, kind: 'skip' })
    await call('POST', '/api/hidden', { trackIds: [track.id] }, friendCookie)
    await call('PUT', `/api/ratings/${track.id}`, { rating: 5 })
    await call('PUT', `/api/ratings/${track.id}`, { rating: 2 }, friendCookie)
    expect((await call('PUT', `/api/ratings/${track.id}`, { rating: 6 })).statusCode).toBe(400)
    const mine = await library()
    expect(mine.personal).toMatchObject({ favorites: [track.id], playlists: [{ id: 'p1', name: 'Mine', trackIds: [track.id] }], playCounts: { [track.id]: 1 }, skipCounts: { [track.id]: 1 }, recentPlayIds: [track.id] })
    expect(mine.tracks).toHaveLength(3)
    const theirs = await library(friendCookie)
    expect(theirs.personal).toMatchObject({ favorites: [], playlists: [], playCounts: {}, hiddenCount: 1, ratings: { [track.id]: 2 } })
    expect(theirs.tracks).toHaveLength(2)
    await call('DELETE', '/api/hidden', undefined, friendCookie)
    expect((await library(friendCookie)).tracks).toHaveLength(3)
    for (const [method, url] of [['GET', '/api/users'], ['POST', '/api/library/scan'], ['DELETE', '/api/users/1'], ['PATCH', '/api/tracks'], ['POST', '/api/tracks'], ['POST', '/api/tracks/delete'], ['PUT', '/api/library/settings']] as const) expect((await call(method, url, undefined, friendCookie)).statusCode).toBe(403)
    expect((await call('DELETE', '/api/users/1')).statusCode).toBe(404)
    expect((await call('DELETE', `/api/users/${friend.id}`)).statusCode).toBe(204)
    expect((await call('GET', '/api/library', undefined, friendCookie)).statusCode).toBe(401)
  })
})

describe('library', () => {
  it('reads tags and covers, and skips Synology system folders', async () => {
    const { tracks } = await library()
    expect(tracks.map(track => track.title).sort()).toEqual(['Apple', 'Zebra', 'loose song'])
    const zebra = tracks.find(track => track.title === 'Zebra')!
    expect(zebra).toMatchObject({ artist: 'Ann', album: 'Alpha', trackNumber: '1', trackCount: '2', year: '2019-12-15', fileName: '01.mp3' })
    expect(zebra.duration).toBeGreaterThan(1)
    expect(zebra.lyrics).toBeUndefined()
    expect((await call('GET', `/api/tracks/${zebra.id}`)).json().lyrics).toBe('la la')
    const cover = await call('GET', zebra.cover)
    expect([cover.statusCode, cover.headers['content-type']]).toEqual([200, 'image/png'])
    expect(tracks.find(track => track.title === 'Apple')!.cover).toBe('/no-cover.svg')
  })
  it('streams whole files and ranges', async () => {
    const zebra = (await library()).tracks.find(track => track.title === 'Zebra')!
    const file = await readFile(path.join(music, 'Ann/Alpha/01.mp3'))
    const whole = await call('GET', zebra.audioUrl!, undefined, cookie, { 'accept-encoding': 'gzip' })
    expect([whole.headers['content-type'], whole.headers['content-encoding'], whole.rawPayload.equals(file)]).toEqual(['audio/mpeg', undefined, true])
    const part = await call('GET', zebra.audioUrl!, undefined, cookie, { range: 'bytes=100-199' })
    expect([part.statusCode, part.headers['content-range'], part.rawPayload.equals(file.subarray(100, 200))]).toEqual([206, `bytes 100-199/${file.length}`, true])
    expect((await call('GET', '/api/tracks/..%2F..%2Fdata%2Fmusync.db/stream')).statusCode).toBe(404)
  })
  it('keeps edits in Musync, leaves files alone, and survives a restart and rescan', async () => {
    const before = await readFile(path.join(music, 'Ann/Alpha/01.mp3'))
    const ids = (await library()).tracks.filter(track => track.album === 'Alpha').map(track => track.id)
    expect((await call('PATCH', '/api/tracks', [{ ids, changes: { genre: 'Rock', cover: png } }])).json().tracks).toHaveLength(2)
    await call('PATCH', '/api/tracks', [{ ids: [ids[0]], changes: { genre: '' } }])
    expect((await call('PATCH', '/api/tracks', [{ ids, changes: { cover: 'data:image/svg+xml;base64,PHN2Zz4=' } }])).statusCode).toBe(400)
    await server.app.close()
    await start()
    await server.scanner.scan()
    const tracks = (await library()).tracks.filter(track => ids.includes(track.id))
    expect(tracks.map(track => [track.id === ids[0], track.genre, track.cover.startsWith('/api/covers/')]).sort()).toEqual([[false, 'Rock', true], [true, '', true]])
    expect((await readFile(path.join(music, 'Ann/Alpha/01.mp3'))).equals(before)).toBe(true)
  })
  it('recognises moved and returning songs, and drops deleted ones', async () => {
    const zebra = (await library()).tracks.find(track => track.title === 'Zebra')!
    await mkdir(path.join(music, 'Moved'))
    await rename(path.join(music, 'Ann/Alpha/01.mp3'), path.join(music, 'Moved/zebra.mp3'))
    await rename(path.join(music, 'loose_song.mp3'), path.join(root, 'away.mp3'))
    await server.scanner.scan()
    let { tracks } = await library()
    expect(tracks).toHaveLength(2)
    expect(tracks.find(track => track.title === 'Zebra')).toMatchObject({ id: zebra.id, fileName: 'zebra.mp3' })
    await rename(path.join(root, 'away.mp3'), path.join(music, 'loose_song.mp3'))
    await server.scanner.scan()
    tracks = (await library()).tracks
    expect(tracks).toHaveLength(3)
  })
  it('keeps the library when the music folder is missing or empty', async () => {
    await rename(music, `${music}-gone`)
    await server.scanner.scan()
    expect((await call('GET', '/api/library/status')).json()).toMatchObject({ error: 'The music folder was not found.', songs: 3 })
    await mkdir(music)
    await server.scanner.scan()
    expect((await call('GET', '/api/library/status')).json().error).toContain('empty')
    expect((await library()).tracks).toHaveLength(3)
  })
  it('lists other songs when one file is broken', async () => {
    await writeFile(path.join(music, 'broken.flac'), 'not really music')
    await server.scanner.scan()
    expect((await call('GET', '/api/library/status')).json()).toMatchObject({ unreadable: 1, songs: 3, error: null })
  })
})

describe('changing music files', () => {
  it('writes edits into MP3s only when turned on, keeping the audio and other tags', async () => {
    const file = path.join(music, 'Ann/Alpha/01.mp3')
    const audio = (await readFile(file)).subarray(-417 * 60)
    const zebra = (await library()).tracks.find(track => track.title === 'Zebra')!
    expect((await call('PUT', '/api/library/settings', { writeTags: true })).statusCode).toBe(204)
    const result = (await call('PATCH', '/api/tracks', [{ ids: [zebra.id], changes: { title: 'Zebra 2' } }])).json()
    expect(result).toMatchObject({ problem: null, tracks: [{ title: 'Zebra 2' }] })
    const saved = await readFile(file)
    expect(await readMp3Tags(new Blob([new Uint8Array(saved)]))).toMatchObject({ title: 'Zebra 2', artist: 'Ann', lyrics: 'la la', cover: png })
    expect(saved.subarray(-417 * 60).equals(audio)).toBe(true)
    expect(await readdir(path.dirname(file))).toEqual(['01.mp3', '02.mp3'])
    await server.scanner.scan()
    expect((await library()).tracks.find(track => track.id === zebra.id)?.title).toBe('Zebra 2')
  })
  it('keeps the edit in Musync when a file cannot be changed', async () => {
    const zebra = (await library()).tracks.find(track => track.title === 'Zebra')!
    await call('PUT', '/api/library/settings', { writeTags: true })
    await chmod(path.join(music, 'Ann/Alpha'), 0o555)
    const result = (await call('PATCH', '/api/tracks', [{ ids: [zebra.id], changes: { genre: 'Jazz' } }])).json()
    const removal = (await call('POST', '/api/tracks/delete', { trackIds: [zebra.id] })).json()
    await chmod(path.join(music, 'Ann/Alpha'), 0o755)
    expect(result.problem).toContain('not allowed')
    expect(result.tracks[0].genre).toBe('Jazz')
    expect(removal).toMatchObject({ deleted: [], problem: expect.stringContaining('not allowed') })
    expect((await library()).tracks).toHaveLength(3)
  })
  it('deletes only the chosen files', async () => {
    const zebra = (await library()).tracks.find(track => track.title === 'Zebra')!
    expect((await call('POST', '/api/tracks/delete', { trackIds: [zebra.id, 'nonsense'] })).json()).toEqual({ deleted: [zebra.id], problem: null })
    expect(await readdir(path.join(music, 'Ann/Alpha'))).toEqual(['02.mp3'])
    await server.scanner.scan()
    expect((await library()).tracks).toHaveLength(2)
  })
})

describe('uploads', () => {
  const upload = async (filename: string, content: Buffer) => {
    const form = new FormData()
    form.append('file', new Blob([new Uint8Array(content)]), filename)
    const request = new Request('http://x', { method: 'POST', body: form })
    return server.app.inject({ method: 'POST', url: '/api/tracks', payload: Buffer.from(await request.arrayBuffer()), headers: { cookie, 'x-musync': '1', 'content-type': request.headers.get('content-type')! } })
  }
  it('adds songs without replacing files or leaving the music folder', async () => {
    expect((await upload('../../evil.mp3', await song({ title: 'One' }))).statusCode).toBe(204)
    expect((await upload('evil.mp3', await song({ title: 'Two' }))).statusCode).toBe(204)
    expect((await upload('page.html', Buffer.from('<script>'))).statusCode).toBe(415)
    await call('POST', '/api/tracks/added')
    expect((await readdir(path.join(music, 'Musync uploads'))).sort()).toEqual(['evil (2).mp3', 'evil.mp3'])
    expect((await library()).tracks.map(track => track.title)).toEqual(expect.arrayContaining(['One', 'Two']))
  })
})

/** Twenty seconds of a chord with a steady beat, as a WAV file. */
function wav(bpm: number) {
  const rate = 11025
  const samples = rate * 20
  const file = Buffer.alloc(44 + samples * 2)
  file.write('RIFF', 0); file.writeUInt32LE(36 + samples * 2, 4); file.write('WAVEfmt ', 8); file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22)
  file.writeUInt32LE(rate, 24); file.writeUInt32LE(rate * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples; i += 1) {
    const sinceBeat = (i / rate) % (60 / bpm)
    const chord = [261.63, 329.63, 392].reduce((sum, pitch) => sum + Math.sin(2 * Math.PI * pitch * i / rate), 0)
    file.writeInt16LE(Math.round(chord * 8000 * Math.exp(-sinceBeat * 4)), 44 + i * 2)
  }
  return file
}

describe('automatic details', () => {
  const requests: string[] = []
  const musicBrainz = (async (url: string) => {
    requests.push(decodeURIComponent(url))
    return Response.json(url.includes('/artist/') ? { genres: [{ name: 'pop', count: 9 }, { name: 'hip hop', count: 4 }, { name: 'joke', count: 0 }] }
      : url.includes('Nobody') ? { recordings: [] }
      : { recordings: [{ score: 100, tags: [{ name: 'hip hop', count: 1 }, { name: 'party', count: 5 }], 'artist-credit': [{ artist: { id: 'a1', name: 'Ann' } }] }] })
  }) as unknown as typeof fetch
  const restart = async () => {
    await server.app.close()
    autoTag = true
    fetchJson = musicBrainz
    await start()
    cookie = await signIn('Owner', 'correct horse')
  }
  const find = async (title: string) => (await library()).tracks.find(track => track.title === title)!

  it('measures songs without touching the file or the owner’s edits', async () => {
    await writeFile(path.join(music, 'beat.wav'), wav(120))
    await restart()
    await server.scanner.scan()
    await server.tagger.start()
    const track = await find('beat')
    expect(track).toMatchObject({ bpm: '120', musicalKey: 'C', automatic: ['bpm', 'musicalKey'] })
    expect(track.energy).toBeGreaterThanOrEqual(0)
    expect(requests).toEqual([])
    expect((await readFile(path.join(music, 'beat.wav'))).equals(wav(120))).toBe(true)
    await call('PATCH', '/api/tracks', [{ ids: [track.id], changes: { bpm: '61' } }])
    expect(await find('beat')).toMatchObject({ bpm: '61', automatic: ['musicalKey'] })
  })

  it('looks up genres only when allowed, and only for songs without a useful one', async () => {
    const tracks = (await library()).tracks
    const idOf = (title: string) => tracks.find(track => track.title === title)!.id
    await call('PATCH', '/api/tracks', [{ ids: [idOf('Apple')], changes: { genre: 'Folk' } }, { ids: [idOf('Zebra')], changes: { genre: 'Music' } }])
    await restart()
    await server.scanner.scan()
    await server.tagger.start()
    expect(requests).toEqual([])
    expect((await call('PUT', '/api/library/settings', { findGenres: true })).statusCode).toBe(204)
    await server.tagger.start()
    // The song without an artist and the one with a genre are not sent anywhere.
    expect(requests).toHaveLength(2)
    expect(requests[0]).toContain('Zebra')
    expect(await find('Zebra')).toMatchObject({ genre: 'Hip Hop, Pop', automatic: ['genre'] })
    expect((await find('Apple')).genre).toBe('Folk')
    await server.tagger.start()
    expect(requests).toHaveLength(2)
  }, 15_000)
})

describe('password recovery', () => {
  const recover = (username: string, code: string, password = 'brand new one') => call('POST', '/api/recover', { username, code, password }, '')

  it('resets a forgotten password with the owner’s code, once', async () => {
    const friend = (await call('POST', '/api/users', { username: 'Friend', password: 'friend password' })).json()
    const session = await signIn('Friend', 'friend password')
    expect((await call('POST', `/api/users/${friend.id}/reset-code`, undefined, session)).statusCode).toBe(403)
    const { code } = (await call('POST', `/api/users/${friend.id}/reset-code`)).json()
    expect(code).toMatch(/^[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/)
    // Nothing changes until the code is used.
    expect((await call('GET', '/api/library', undefined, session)).statusCode).toBe(200)
    expect((await recover('Owner', code)).statusCode).toBe(400)
    expect((await recover('Friend', code, 'short')).statusCode).toBe(400)

    const response = await recover('friend', code.toLowerCase().replaceAll('-', ' '))
    expect([response.statusCode, response.json().recoveryKey]).toEqual([200, null])
    expect((await call('GET', '/api/library', undefined, session)).statusCode).toBe(401)
    expect((await call('GET', '/api/library', undefined, await signIn('Friend', 'brand new one'))).statusCode).toBe(200)
    expect((await recover('Friend', code)).statusCode).toBe(400)
  })
  it('lets a reset code run out after a day', async () => {
    const friend = (await call('POST', '/api/users', { username: 'Friend', password: 'friend password' })).json()
    const { code } = (await call('POST', `/api/users/${friend.id}/reset-code`)).json()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 24 * 60 * 60 * 1000 + 1)
    try { expect((await recover('Friend', code)).statusCode).toBe(400) } finally { clock.mockRestore() }
  })
  it('lets the owner back in with a recovery key, and replaces it', async () => {
    expect((await call('POST', '/api/recovery-key', { password: 'wrong password' })).statusCode).toBe(400)
    const { recoveryKey } = (await call('POST', '/api/recovery-key', { password: 'correct horse' })).json()
    const response = await recover('Owner', recoveryKey)
    expect(response.statusCode).toBe(200)
    const next = response.json().recoveryKey
    expect(next).not.toBe(recoveryKey)
    expect((await recover('Owner', recoveryKey)).statusCode).toBe(400)
    expect((await recover('Owner', next)).statusCode).toBe(200)
  })
  it('accepts a file on the NAS for the owner only, and only once', async () => {
    await call('POST', '/api/users', { username: 'Friend', password: 'friend password' })
    const file = path.join(root, 'reset-code.txt')
    await writeFile(file, 'too short')
    expect((await recover('Owner', 'too short')).statusCode).toBe(400)
    await writeFile(file, '﻿purple monkey dishwasher\r\n')
    expect((await recover('Friend', 'purple monkey dishwasher')).statusCode).toBe(400)
    expect((await recover('Owner', 'purple monkey dishwasher')).statusCode).toBe(200)
    expect((await recover('Owner', 'purple monkey dishwasher')).statusCode).toBe(400)
  })
  it('limits guesses across names', async () => {
    const guesses = []
    for (let index = 0; index < 11; index += 1) guesses.push((await recover(`Name ${index}`, 'ABCD-ABCD-ABCD')).statusCode)
    expect(guesses.slice(0, 10)).toEqual(Array(10).fill(400))
    expect(guesses[10]).toBe(429)
  })
})

describe('personal music folders', () => {
  let anna: string
  let ben: string
  let annaId: number
  let benId: number
  const match = (id: number, body: unknown, as = cookie) => call('PUT', `/api/users/${id}/profile`, body, as)
  const link = (folder: string | null, as: string, create?: boolean) => call('PUT', '/api/my-folder', { folder, create }, as)
  const titles = async (as: string) => (await library(as)).tracks.map(track => track.title).sort()
  const addPersonal = async (file: string, tags: AudioTags) => {
    await mkdir(path.dirname(path.join(root, 'people', file)), { recursive: true })
    await writeFile(path.join(root, 'people', file), await song(tags))
  }
  beforeEach(async () => {
    await addPersonal('anna/Own/a.mp3', { title: 'Anna song', artist: 'A', album: 'Own' })
    await addPersonal('ben/b.mp3', { title: 'Ben song', artist: 'B', album: 'Own' })
    annaId = (await call('POST', '/api/users', { username: 'Anna', password: 'anna password' })).json().id
    benId = (await call('POST', '/api/users', { username: 'Ben', password: 'ben password' })).json().id
    anna = await signIn('Anna', 'anna password')
    ben = await signIn('Ben', 'ben password')
    expect((await link('', anna)).statusCode).toBe(409)
    expect((await match(annaId, { profile: 'anna', shared: true })).json()).toMatchObject({ profile: 'anna', folder: null, sharedLibrary: true })
    expect((await match(benId, { profile: 'ben', shared: false })).statusCode).toBe(200)
    expect((await link('Own', anna)).json()).toMatchObject({ folder: 'anna/Own' })
    expect((await link('', ben)).json()).toMatchObject({ folder: 'ben' })
    await server.scanner.scanNew()
  })

  it('shows each person their own songs, and the shared ones only if allowed', async () => {
    expect(await titles(cookie)).toEqual(['Apple', 'Zebra', 'loose song'])
    expect(await titles(anna)).toEqual(['Anna song', 'Apple', 'Zebra', 'loose song'])
    expect(await titles(ben)).toEqual(['Ben song'])
    const songs = (await library(anna)).tracks
    expect(songs.filter(track => !track.readOnly).map(track => track.title)).toEqual(['Anna song'])
    expect((await call('GET', '/api/library/status', undefined, ben)).json()).toMatchObject({ songs: 1, manages: true, writable: true, error: null })
  })

  it('refuses every route to a song that is not theirs', async () => {
    const own = (await library(anna)).tracks.find(track => track.title === 'Anna song')!
    expect((await call('GET', own.audioUrl!, undefined, anna)).statusCode).toBe(200)
    for (const outsider of [ben, cookie]) {
      expect((await call('GET', own.audioUrl!, undefined, outsider)).statusCode).toBe(404)
      expect((await call('GET', `/api/tracks/${own.id}`, undefined, outsider)).statusCode).toBe(404)
      expect((await call('PATCH', '/api/tracks', [{ ids: [own.id], changes: { title: 'Taken' } }], outsider)).statusCode).toBe(403)
      expect((await call('POST', '/api/tracks/delete', { trackIds: [own.id] }, outsider)).statusCode).toBe(403)
      await call('PUT', `/api/favorites/${own.id}`, undefined, outsider)
      await call('POST', '/api/hidden', { trackIds: [own.id] }, outsider)
      expect((await library(outsider)).personal).toMatchObject({ favorites: [], hiddenCount: 0 })
    }
    expect(await readdir(path.join(root, 'people/anna/Own'))).toEqual(['a.mp3'])
  })

  it('lets a person change their own songs but not shared ones', async () => {
    const songs = (await library(anna)).tracks
    const own = songs.find(track => track.title === 'Anna song')!
    const shared = songs.find(track => track.title === 'Apple')!
    expect((await call('PATCH', '/api/tracks', [{ ids: [own.id, shared.id], changes: { genre: 'Pop' } }], anna)).statusCode).toBe(403)
    expect((await library(anna)).tracks.find(track => track.id === own.id)!.genre).toBeUndefined()
    expect((await call('PUT', '/api/library/settings', { findGenres: true }, anna)).statusCode).toBe(403)
    expect((await call('PUT', '/api/library/settings', { writeTags: true }, anna)).statusCode).toBe(204)
    expect((await call('GET', '/api/library/status')).json().writeTags).toBe(false)
    expect((await call('PATCH', '/api/tracks', [{ ids: [own.id], changes: { title: 'Renamed' } }], anna)).json()).toMatchObject({ problem: null, tracks: [{ title: 'Renamed' }] })
    expect((await readMp3Tags(new Blob([new Uint8Array(await readFile(path.join(root, 'people/anna/Own/a.mp3')))]))).title).toBe('Renamed')
    expect((await call('POST', '/api/tracks/delete', { trackIds: [own.id] }, anna)).json()).toMatchObject({ deleted: [own.id] })
    expect(await readdir(path.join(root, 'people/anna/Own'))).toEqual([])
  })

  it('puts uploads in the uploader’s own folder', async () => {
    const upload = async (as: string) => {
      const boundary = 'musync-test'
      const payload = Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="new.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n`), await song({ title: 'New' }), Buffer.from(`\r\n--${boundary}--\r\n`)])
      return call('POST', '/api/tracks', payload, as, { 'content-type': `multipart/form-data; boundary=${boundary}` })
    }
    expect((await upload(ben)).statusCode).toBe(204)
    expect(await readdir(path.join(root, 'people/ben/Musync uploads'))).toEqual(['new.mp3'])
    expect(await readdir(music)).not.toContain('Musync uploads')
    await symlink(music, path.join(root, 'people/anna/Own/Musync uploads'))
    expect((await upload(anna)).statusCode).toBe(403)
    await call('POST', '/api/users', { username: 'Listener', password: 'listener pass' })
    expect((await upload(await signIn('Listener', 'listener pass'))).statusCode).toBe(403)
  })

  it('matches each person with a NAS profile of their own', async () => {
    await symlink(music, path.join(root, 'people/sneaky'))
    for (const profile of ['', '..', '../music', '.hidden', 'missing', 'sneaky', 'anna', 'anna/Own']) expect((await match(benId, { profile, shared: false })).statusCode, profile).toBeGreaterThanOrEqual(400)
    expect((await match(benId, { profile: 'ben', shared: true }, ben)).statusCode).toBe(403)
    expect((await call('GET', '/api/nas-profiles', undefined, anna)).statusCode).toBe(403)
    expect((await call('GET', '/api/nas-profiles')).json()).toEqual({ available: true, path: '', folders: ['anna', 'ben'] })
    expect((await match(benId, { profile: 'ben new', shared: false, create: true })).json()).toMatchObject({ profile: 'ben new', folder: null })
    expect((await match(benId, { profile: 'anna', shared: false, create: true })).statusCode).toBe(409)
  })

  it('keeps people inside their own profile when they pick a folder', async () => {
    await symlink(path.join(root, 'people/anna'), path.join(root, 'people/ben/link'))
    expect((await call('GET', '/api/my-folder', undefined, anna)).json()).toEqual({ available: true, path: '', folders: ['Own'] })
    for (const folder of ['..', '../anna', '/../anna/Own', 'link', 'link/Own', 'missing', '.hidden']) {
      expect((await link(folder, ben)).statusCode, folder).toBeGreaterThanOrEqual(400)
      expect((await call('GET', `/api/my-folder?in=${encodeURIComponent(folder)}`, undefined, ben)).statusCode, folder).toBeGreaterThanOrEqual(400)
    }
    expect((await link('../anna/x', ben, true)).statusCode).toBeGreaterThanOrEqual(400)
    expect((await link('link/x', ben, true)).statusCode).toBeGreaterThanOrEqual(400)
    expect(await readdir(path.join(root, 'people/anna'))).toEqual(['Own'])
    expect((await call('GET', '/api/my-folder')).statusCode).toBe(409)
    expect((await link('Music', ben, true)).json().folder).toBe('ben/Music')
  })

  it('stops using a linked folder that is later swapped for a link to someone else’s', async () => {
    await mkdir(path.join(root, 'people/ben/Music'))
    await link('Music', ben)
    await server.scanner.scanNew()
    await rm(path.join(root, 'people/ben/Music'), { recursive: true })
    await symlink(path.join(root, 'people/anna/Own'), path.join(root, 'people/ben/Music'))
    await server.scanner.scanNew()
    expect(await titles(ben)).toEqual([])
    expect((await call('GET', '/api/library/status', undefined, ben)).json().error).toContain('outside your NAS profile')
  })

  it('will not play a song swapped for a link to someone else’s', async () => {
    const own = (await library(ben)).tracks[0]
    await rm(path.join(root, 'people/ben/b.mp3'))
    await symlink(path.join(root, 'people/anna/Own/a.mp3'), path.join(root, 'people/ben/b.mp3'))
    expect((await call('GET', own.audioUrl!, undefined, ben)).statusCode).toBe(404)
  })

  it('keeps a personal folder out of the shared library even when it is inside it', async () => {
    await server.app.close()
    server = await createApp({ musicDir: root, peopleDir: path.join(root, 'people'), resetFile: '', dataDir: path.join(root, 'data'), webDir: path.join(root, 'web'), port: 0, host: '', scanMinutes: 0, composeHandle: null }, { logger: false, autoTag: false })
    await server.scanner.scan()
    expect(await titles(cookie)).toEqual(['Apple', 'Zebra', 'loose song'])
  })

  it('keeps ratings and edits when a folder is unlinked and linked again, and files when a person is removed', async () => {
    const [own] = (await library(ben)).tracks
    await call('PUT', `/api/ratings/${own.id}`, { rating: 4 }, ben)
    // Unlinking must not open the shared library to someone the owner kept out of it.
    expect((await link(null, ben)).json()).toMatchObject({ folder: null, profile: 'ben', sharedLibrary: false })
    await server.scanner.scanNew()
    expect(await titles(ben)).toEqual([])
    await link('', ben)
    await server.scanner.scanNew()
    const again = await library(ben)
    expect([again.tracks[0].id, again.personal.ratings[own.id]]).toEqual([own.id, 4])
    expect((await call('DELETE', `/api/users/${benId}`)).statusCode).toBe(204)
    await server.scanner.scanNew()
    expect(await readdir(path.join(root, 'people/ben'))).toEqual(['b.mp3'])
    expect(await titles(cookie)).toHaveLength(3)
  })

  it('tells only the affected person about a missing folder', async () => {
    await rm(path.join(root, 'people/ben'), { recursive: true })
    await server.scanner.scanNew()
    expect((await call('GET', '/api/library/status', undefined, ben)).json().error).toContain('not found')
    expect((await call('GET', '/api/library/status')).json().error).toBeNull()
    expect((await call('GET', '/api/library/status', undefined, anna)).json().error).toBeNull()
  })
})

describe('hidden songs and duplicates', () => {
  it('lists hidden songs and brings back the chosen ones', async () => {
    const { tracks } = await library()
    await call('POST', '/api/hidden', { trackIds: tracks.map(track => track.id) })
    const hidden = (await call('GET', '/api/hidden')).json() as Track[]
    expect(hidden.map(track => track.title)).toEqual(['Apple', 'Zebra', 'loose song'])
    await call('POST', '/api/hidden/restore', { trackIds: [hidden[0].id] })
    const after = await library()
    expect([after.tracks.map(track => track.title), after.personal.hiddenCount]).toEqual([['Apple'], 2])
  })

  it('moves favorites, ratings, plays and playlists to the copy that is kept', async () => {
    const { tracks } = await library()
    const [keep, extra] = ['Apple', 'Zebra'].map(title => tracks.find(track => track.title === title)!)
    await call('POST', '/api/users', { username: 'Friend', password: 'friend password' })
    const friend = await signIn('Friend', 'friend password')
    for (const person of [cookie, friend]) {
      await call('PUT', `/api/favorites/${extra.id}`, undefined, person)
      await call('PUT', `/api/ratings/${extra.id}`, { rating: 5 }, person)
      await call('POST', '/api/plays', { trackId: extra.id, kind: 'play' }, person)
      await call('PUT', '/api/playlists/p1', { name: 'Mine', trackIds: [extra.id, keep.id] }, person)
    }
    expect((await call('POST', '/api/tracks/merge', { keep: keep.id, others: [extra.id], how: 'delete' }, friend)).statusCode).toBe(403)
    expect((await call('POST', '/api/tracks/merge', { keep: keep.id, others: [extra.id, keep.id], how: 'delete' })).json()).toEqual({ deleted: [extra.id], problem: null })
    for (const person of [cookie, friend]) {
      expect((await library(person)).personal).toMatchObject({ favorites: [keep.id], ratings: { [keep.id]: 5 }, playCounts: { [keep.id]: 1 }, playlists: [{ trackIds: [keep.id] }] })
    }
    expect(await readdir(path.join(music, 'Ann/Alpha'))).toEqual(['02.mp3'])
  })

  it('keeps the rules of a smart playlist, also when an older app renames it', async () => {
    const rules = { filters: { stars: 4 }, limit: 25 }
    await call('PUT', '/api/playlists/s1', { name: 'Best', trackIds: [], rules })
    await call('PUT', '/api/playlists/s1', { name: 'Best of', trackIds: [] })
    expect((await library()).personal.playlists).toEqual([{ id: 's1', name: 'Best of', trackIds: [], rules }])
  })
})

it('upgrades an earlier database and keeps a copy of it', async () => {
  await server.app.close()
  const data = path.join(root, 'data')
  const db = new DatabaseSync(path.join(data, 'musync.db'))
  db.exec('DROP INDEX tracks_owner; ALTER TABLE tracks DROP COLUMN owner_id; ALTER TABLE playlists DROP COLUMN rules; PRAGMA user_version = 3')
  for (const column of ['folder', 'shared_library', 'write_tags', 'recovery_hash', 'recovery_at', 'reset_hash', 'reset_expires', 'profile']) db.exec(`ALTER TABLE users DROP COLUMN ${column}`)
  db.close()
  await start()
  expect((await library()).tracks).toHaveLength(3)
  expect(await readdir(data)).toContain('musync-before-version-5.db')
})
