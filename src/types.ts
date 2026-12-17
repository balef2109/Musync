export type Track = {
  id: string
  title: string
  artist: string
  albumArtist?: string
  album: string
  year?: string
  genre?: string
  trackNumber?: string
  trackCount?: string
  discNumber?: string
  discCount?: string
  composer?: string
  notes?: string
  publisher?: string
  copyright?: string
  language?: string
  isrc?: string
  mood?: string
  bpm?: string
  musicalKey?: string
  rating?: string
  lyrics?: string
  duration: number
  cover: string
  audioUrl?: string
  file?: Blob
  fileName?: string
  source?: 'nas' | 'local' | 'demo' | 'playlist'
  remoteId?: string
  added?: boolean
  addedAt?: number
  /** Details Musync worked out itself, rather than read from the file or the owner's edits. */
  automatic?: AutomaticTag[]
  /** How loud and busy a song sounds, from 0 to 1. */
  energy?: number
  /** Size of the music file in bytes. */
  size?: number
  /** With a server: a song in someone else's library, which this person can play but not change. */
  readOnly?: boolean
}

export type AutomaticTag = 'genre' | 'bpm' | 'musicalKey'

/** A playlist with rules fills itself; its trackIds are worked out from them. Read the rules with `readRules`. */
export type Playlist = { id: string; name: string; trackIds: string[]; rules?: Record<string, unknown> }
export type EditableField = 'title' | 'artist' | 'album' | 'year' | 'genre' | 'trackNumber' | 'discNumber' | 'composer'
export type SortField = 'title' | 'artist' | 'album' | 'rating'
export type SortDirection = 'asc' | 'desc'
export type MetaColumn = 'rating' | 'year' | 'genre' | 'trackNumber' | 'discNumber' | 'composer'
export type ArtworkResult = { id: string; title: string; artist: string; cover: string; /** What kind of release it is and its year, such as "Single, 2021". */ kind?: string }
export type ArtistImage = { url: string; pageTitle?: string; custom?: boolean }
export type LibraryManifest = { tracks: Array<{ id?: string; title: string; artist?: string; albumArtist?: string; album?: string; year?: string; releaseDate?: string; genre?: string; trackNumber?: string; trackCount?: string; discNumber?: string; discCount?: string; composer?: string; notes?: string; publisher?: string; copyright?: string; language?: string; isrc?: string; mood?: string; bpm?: string; musicalKey?: string; rating?: string; lyrics?: string; addedAt?: number; duration?: number; cover?: string; url: string }> }

export type PlayHistoryEvent = { trackId: string; playedAt: number }
/** The music folder line in compose.yaml. `waiting` means it was changed but the project has not been built again. */
export type MusicFolder = { folder: string | null; line: string | null; saved: boolean; waiting: boolean; editable: boolean }
/** `profile` is the person's own place on the NAS, chosen by the owner. `folder` is the music folder they linked in it, starting with the profile's name.
 *  `sharedLibrary` is whether they see the owner's songs. */
export type ServerUser = { id: number; username: string; isAdmin: boolean; profile: string | null; folder: string | null; sharedLibrary: boolean }
export type SignedIn = { user: ServerUser; recoveryKey: string | null }
export type PeopleFolders = { available: boolean; path: string; folders: string[] }
export type ServerStatus = { app: 'musync'; serverId: string; needsSetup: boolean; user: ServerUser | null }
export type PersonalData = {
  favorites: string[]
  playlists: Playlist[]
  playCounts: Record<string, number>
  skipCounts: Record<string, number>
  recentPlayIds: string[]
  playHistory: PlayHistoryEvent[]
  hiddenCount: number
  ratings: Record<string, number>
}
export type LibraryStatus = { scanning: boolean; checked: number; total: number; finishedAt: number | null; unreadable: number; error: string | null; songs: number; /** Whether this person looks after a library: the shared one, or their own folder. */ manages: boolean; writable: boolean; writeTags: boolean; findGenres: boolean; tagging: { measuring: number; findingGenres: number; tagged: number; problem: string | null } }
export type EditResult = { tracks: Track[]; problem: string | null }
export type DeleteResult = { deleted: string[]; problem: string | null }
