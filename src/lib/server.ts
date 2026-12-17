import type { DeleteResult, EditResult, LibraryStatus, MusicFolder, PeopleFolders, PersonalData, Playlist, ServerStatus, ServerUser, SignedIn, Track } from '../types'
import type { AudioTags } from './tags'

export class ServerError extends Error {
  status: number
  constructor(message: string, status: number) { super(message); this.status = status }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/api/${path}`, {
      method,
      headers: { 'X-Musync': '1', ...(body !== undefined && !(body instanceof FormData) && { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
    })
  } catch {
    throw new ServerError('Musync could not be reached. Check your connection.', 0)
  }
  const data = response.headers.get('content-type')?.includes('application/json') ? await response.json() as T & { message?: string } : undefined
  if (!response.ok) throw new ServerError(data?.message || `The Musync server returned an error (${response.status}).`, response.status)
  return data as T
}

const segment = encodeURIComponent

export const api = {
  /** The server's status, or null when this copy of the app is running without a Musync server. */
  async status(): Promise<ServerStatus | null> {
    const status = await request<ServerStatus | undefined>('GET', 'status').catch(error => {
      if (error instanceof ServerError && error.status === 404) return undefined
      throw error
    })
    return status?.app === 'musync' ? status : null
  },
  setUp: (username: string, password: string) => request<SignedIn>('POST', 'setup', { username, password }),
  recover: (username: string, code: string, password: string) => request<SignedIn>('POST', 'recover', { username, code, password }),
  recoveryKeyStatus: () => request<{ createdAt: number | null }>('GET', 'recovery-key'),
  newRecoveryKey: (password: string) => request<{ recoveryKey: string }>('POST', 'recovery-key', { password }),
  signIn: (username: string, password: string) => request<ServerUser>('POST', 'sign-in', { username, password }),
  createPhoneCode: () => request<{ code: string }>('POST', 'phone-code'),
  usePhoneCode: (code: string) => request<ServerUser>('POST', 'phone-code/use', { code }),
  signOut: () => request<void>('POST', 'sign-out'),
  changePassword: (current: string, next: string) => request<void>('POST', 'password', { current, next }),
  users: () => request<ServerUser[]>('GET', 'users'),
  addUser: (username: string, password: string) => request<ServerUser>('POST', 'users', { username, password }),
  createResetCode: (id: number) => request<{ code: string }>('POST', `users/${id}/reset-code`),
  nasProfiles: () => request<PeopleFolders>('GET', 'nas-profiles'),
  setProfile: (id: number, choice: { profile: string | null; shared: boolean; create?: boolean }) => request<ServerUser>('PUT', `users/${id}/profile`, choice),
  myFolders: (folder: string) => request<PeopleFolders>('GET', `my-folder?in=${segment(folder)}`),
  linkMyFolder: (folder: string, create = false) => request<ServerUser>('PUT', 'my-folder', { folder, create }),
  unlinkMyFolder: () => request<ServerUser>('PUT', 'my-folder', { folder: null }),
  removeUser: (id: number) => request<void>('DELETE', `users/${id}`),
  library: () => request<{ tracks: Track[]; personal: PersonalData }>('GET', 'library'),
  libraryStatus: () => request<LibraryStatus>('GET', 'library/status'),
  musicFolder: () => request<MusicFolder>('GET', 'library/folder'),
  setMusicFolder: (folder: string) => request<MusicFolder>('PUT', 'library/folder', { folder }),
  scan: () => request<void>('POST', 'library/scan'),
  track: (id: string) => request<Track>('GET', `tracks/${segment(id)}`),
  editTracks: (ids: string[], changes: AudioTags) => request<EditResult>('PATCH', 'tracks', [{ ids, changes }]),
  upload(file: File) {
    const form = new FormData()
    form.append('file', file, file.name)
    return request<void>('POST', 'tracks', form)
  },
  finishUpload: () => request<void>('POST', 'tracks/added'),
  setFavorite: (id: string, favorite: boolean) => request<void>(favorite ? 'PUT' : 'DELETE', `favorites/${segment(id)}`),
  savePlaylist: ({ id, name, trackIds, rules }: Playlist) => request<void>('PUT', `playlists/${segment(id)}`, { name, trackIds, rules }),
  deletePlaylist: (id: string) => request<void>('DELETE', `playlists/${segment(id)}`),
  recordPlay: (trackId: string, kind: 'play' | 'skip') => request<void>('POST', 'plays', { trackId, kind }),
  rate: (id: string, rating: number) => request<void>('PUT', `ratings/${segment(id)}`, { rating }),
  deleteFiles: (trackIds: string[]) => request<DeleteResult>('POST', 'tracks/delete', { trackIds }),
  merge: (keep: string, others: string[], how: 'delete' | 'hide') => request<DeleteResult>('POST', 'tracks/merge', { keep, others, how }),
  changeSettings: (settings: { writeTags?: boolean; findGenres?: boolean }) => request<void>('PUT', 'library/settings', settings),
  hide: (trackIds: string[]) => request<void>('POST', 'hidden', { trackIds }),
  hidden: () => request<Track[]>('GET', 'hidden'),
  restoreHidden: (trackIds: string[]) => request<void>('POST', 'hidden/restore', { trackIds }),
  unhideAll: () => request<void>('DELETE', 'hidden'),
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Something went wrong.'
