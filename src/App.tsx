import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ListFilter, Music2, Pencil, Play, Shuffle, Trash2, Upload, WifiOff, X } from 'lucide-react'
import './index.css'
import { AlbumArtworkModal } from './components/AlbumArtworkModal'
import { ArtistImageModal } from './components/ArtistImageModal'
import { CleanupPage } from './components/CleanupPage'
import { ConnectNasModal } from './components/ConnectNasModal'
import { ConfirmModal } from './components/ConfirmModal'
import { DownloadsBar } from './components/DownloadsBar'
import { DeleteSongsModal, type RemovalKind } from './components/DeleteSongsModal'
import { FilterChips } from './components/FilterPanel'
import { Home } from './components/Home'
import { ImportModal } from './components/ImportModal'
import { MyFolderModal } from './components/MyMusicFolder'
import { NowPlaying } from './components/NowPlaying'
import { PlaylistNameModal } from './components/PlaylistNameModal'
import { PlayerBar } from './components/PlayerBar'
import { QueuePanel } from './components/QueuePanel'
import { Sidebar } from './components/Sidebar'
import { PlaylistsPage } from './components/PlaylistsPage'
import { AlbumGrid, ArtistGrid } from './components/LibraryGrids'
import { SearchTabs, type SearchTab } from './components/SearchTabs'
import { SettingsPage } from './components/SettingsPage'
import { SmartPlaylistModal } from './components/SmartPlaylistModal'
import { SongEditor } from './components/SongEditor'
import { Toasts } from './components/Toasts'
import { TopBar } from './components/TopBar'
import { TrackTable } from './components/TrackTable'
import { Welcome } from './components/Welcome'
import { useArtistImages } from './hooks/useArtistImages'
import { useToasts } from './hooks/useToasts'
import { useDownloads } from './hooks/useDownloads'
import { DOWNLOADS_ID, downloadsFirst, isDownloads, markFor, downloadSummary, formatSize } from './lib/downloads'
import { addedMessage, playsNextMessage, removedMessage, skippedMessage, stoppedMessage } from './lib/messages'
import { useListening } from './hooks/useListening'
import { savedView, useBackButton } from './hooks/useBackButton'
import { usePlayback } from './hooks/usePlayback'
import { useServerSync } from './hooks/useServerSync'
import { changedTags, type SongDraft } from './lib/draft'
import { getAudioDuration, isMp3 } from './lib/files'
import { metaColumnLabels } from './lib/format'
import { covers, createSampleTracks, moveId, orderTracks, ratingOf, reconcileNasTracks, removeLegacyDemo, replaceIds, type TrackOrder, restoreIds } from './lib/library'
import { findMetadataMatch, isMissingMetadata, type MetadataMatch } from './lib/metadata'
import { activeFilters, filterTracks, noFilters, type SongFilters } from './lib/filters'
import { buildMoodMix, createMoodPlaylistId, moodOptions, type MoodKey } from './lib/moods'
import { api, errorMessage } from './lib/server'
import { describeRules, fillPlaylists, noRules, readRules, type SmartRules } from './lib/smart'
import { deleteLocalTrack, loadLocalTracks, readNasCache, readStored, saveLocalTrack, updateNasCache, writeNasCache, writeStored } from './lib/storage'
import { readMp3Tags, writeMp3Tags, type AudioTags } from './lib/tags'
import { searchLibrary } from './lib/search'
import { isPhoneSize } from './lib/phone'
import type { EditableField, LibraryManifest, MetaColumn, PersonalData, Playlist, ServerUser, SortDirection, SortField, Track } from './types'

export type ServerConnection = { user: ServerUser; onSignedOut: () => void; onUserChanged: (user: ServerUser) => void }

/** The chosen extra columns. Choices saved before ratings existed gain the Rating column once, if there is room. */
function readColumns() {
  const earlier = readStored<MetaColumn[]>('musync-custom-columns', [])
  return readStored<MetaColumn[] | null>('musync-columns', null) ?? (earlier.includes('rating') || earlier.length >= 4 ? earlier : ['rating' as const, ...earlier])
}

function App({ server }: { server?: ServerConnection }) {
  const [tracks, setTracks] = useState<Track[]>(() => {
    if (server) return []
    const seededAt = Date.now()
    return readNasCache().map((track, index) => ({ ...track, addedAt: track.addedAt || seededAt - index }))
  })
  const [libraryLoaded, setLibraryLoaded] = useState(false)
  const [notice, setNotice] = useState('')
  const { toasts, showToast, closeToast } = useToasts()
  const [stopped, setStopped] = useState('')
  /** The mood mix that just started, while it can still be saved. */
  const [playingMix, setPlayingMix] = useState<{ name: string; trackIds: string[] } | null>(null)
  const [favorites, setFavorites] = useState<string[]>(() => server ? [] : readStored('musync-favorites', []))
  const [playlists, setPlaylists] = useState<Playlist[]>(() => server ? [] : readStored('musync-playlists', []))
  // After a reload, the screen that was open comes back.
  const [startView] = useState(() => savedView<{ nav: string; playlist: string | null; context: { kind: 'album' | 'artist'; value: string } | null; search?: string }, SearchTab>())
  const [activeNav, setActiveNav] = useState(startView?.view.nav ?? 'Home')
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => readStored('musync-sidebar-collapsed', false))
  const toggleSidebar = () => { setSidebarCollapsed(!sidebarCollapsed); writeStored('musync-sidebar-collapsed', !sidebarCollapsed) }
  const [songsView, setSongsView] = useState<'alphabetical' | 'lastAdded'>('alphabetical')
  const [activePlaylist, setActivePlaylist] = useState<string | null>(startView?.view.playlist ?? null)
  const [libraryContext, setLibraryContext] = useState<{ kind: 'album' | 'artist'; value: string } | null>(startView?.view.context ?? null)
  /** What is typed in the search box, and the search whose results are showing. */
  const [searchText, setSearchText] = useState(startView?.view.search ?? '')
  const [search, setSearch] = useState(startView?.view.search ?? '')
  const [searchTab, setSearchTab] = useState<SearchTab>(startView?.detail ?? 'songs')
  const [showQueue, setShowQueue] = useState(false)
  const [newPlaylistTrackIds, setNewPlaylistTrackIds] = useState<string[] | null>(null)
  const [deleteRequestIds, setDeleteRequestIds] = useState<string[]>([])
  const [renamingPlaylist, setRenamingPlaylist] = useState<Playlist | null>(null)
  const [deletingPlaylist, setDeletingPlaylist] = useState<Playlist | null>(null)
  /** The smart playlist being made or, with an ID, changed. */
  const [smartDraft, setSmartDraft] = useState<{ id?: string; name?: string; rules: SmartRules } | null>(null)
  const [filters, setFilters] = useState<SongFilters>(noFilters)
  const isFiltering = activeFilters(filters).length > 0
  const showsResults = activeNav === 'Search'
  const isSearching = showsResults || isFiltering
  const [sortField, setSortField] = useState<SortField>('title')
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc')
  const [albumOrder, setAlbumOrder] = useState(true)
  const [customColumns, setCustomColumns] = useState<MetaColumn[]>(() => readColumns().filter(column => column in metaColumnLabels).slice(0, 4))
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>([])
  const [menuTrack, setMenuTrack] = useState<string | null>(null)
  const [metadataScanning, setMetadataScanning] = useState(false)
  const [metadataScanStatus, setMetadataScanStatus] = useState('')
  const [playlistTarget, setPlaylistTarget] = useState<string | null>(null)
  const [showNas, setShowNas] = useState(false)
  const [manifestUrl, setManifestUrl] = useState(() => localStorage.getItem('musync-manifest-url') ?? '')
  const [nasApiBaseUrl, setNasApiBaseUrl] = useState(() => localStorage.getItem('musync-nas-api') ?? '')
  const [nasApiToken, setNasApiToken] = useState('')
  const [nasStatus, setNasStatus] = useState('Not connected')
  const [connecting, setConnecting] = useState(false)
  const [editingTrack, setEditingTrack] = useState<Track | null>(null)
  const [editingArtist, setEditingArtist] = useState<string | null>(null)
  const [editingAlbum, setEditingAlbum] = useState<Track | null>(null)
  const [hiddenCount, setHiddenCount] = useState(0)
  const folderOfferKey = `musync-folder-offered-${server?.user.id}`
  /** Choosing your own music folder. Offered once by itself, when the NAS profile is ready but no folder is linked. */
  const [choosingFolder, setChoosingFolder] = useState<'first' | 'again' | null>(() => server && server.user.profile !== null && server.user.folder === null && !readStored(folderOfferKey, false) ? 'first' : null)
  const chooseFolder = () => { setNotice(''); setChoosingFolder('again') }
  const closeFolderChoice = () => { setChoosingFolder(null); writeStored(folderOfferKey, true) }
  const fileInputRef = useRef<HTMLInputElement>(null)

  const listening = useListening(tracks, libraryLoaded, server?.user.id)
  const downloads = useDownloads(server?.user.id, playlists.find(isDownloads), tracks)
  const [confirmsDownloadsOff, setConfirmsDownloadsOff] = useState(false)
  const downloadStatus = downloads.status
  // Offline, the whole library stays in view, but only the songs saved on this phone can play.
  const isOffline = Boolean(downloadStatus?.offline)
  const savedSongs = downloadStatus?.saved
  const playableSongs = useMemo(() => isOffline ? new Set(savedSongs) : null, [isOffline, savedSongs])
  const isUnavailable = useCallback((id: string) => Boolean(playableSongs && !playableSongs.has(id)), [playableSongs])
  const { audioRef, audioProps, ...player } = usePlayback(tracks, {
    storageKey: server ? `musync-playback-${server.user.id}` : 'musync-playback',
    onStarted: id => { listening.recordStarted(id); if (server) api.recordPlay(id, 'play').catch(() => undefined) },
    onSkipped: id => { listening.recordSkipped(id); if (server) api.recordPlay(id, 'skip').catch(() => undefined) },
    onFailed: (track, problem, hasStopped) => { if (hasStopped) setStopped(stoppedMessage(problem)); else showToast(skippedMessage(track.title, problem)) },
    onWorking: () => setStopped(''),
    playable: playableSongs,
    onUnplayable: track => showToast({ text: track ? `“${track.title}” isn’t saved on this phone, so it can’t play offline.` : 'None of these songs are saved on this phone, so they can’t play offline.', isNew: false }),
  })
  const { currentTrack, currentId, isPlaying } = player
  const { loadHistory, playCounts, playHistory } = listening
  const listeningFacts = useMemo(() => ({ favorites, playCounts, playHistory }), [favorites, playCounts, playHistory])
  /** The playlists as shown, with smart ones filled in. `playlists` itself is what gets saved. */
  const filledPlaylists = useMemo(() => fillPlaylists(playlists, tracks, listeningFacts), [playlists, tracks, listeningFacts])
  /** Smart playlists fill themselves, so songs cannot be added to them. */
  const manualPlaylists = useMemo(() => downloadsFirst(playlists.filter(playlist => !playlist.rules)), [playlists])
  useEffect(() => {
    // Everyone with an account gets one, made the first time their library loads.
    if (server && libraryLoaded && !playlists.some(isDownloads)) startTransition(() => setPlaylists(current => current.some(isDownloads) ? current : [{ id: DOWNLOADS_ID, name: 'Downloads', trackIds: [] }, ...current]))
  }, [server, libraryLoaded, playlists])
  const showServerLibrary = useCallback(({ tracks: latest, personal }: { tracks: Track[]; personal: PersonalData }) => {
    // Ratings are personal, so they arrive apart from the shared song details.
    setTracks(latest.map(track => personal.ratings[track.id] ? { ...track, rating: String(personal.ratings[track.id]) } : track))
    setFavorites(personal.favorites)
    setPlaylists(personal.playlists)
    setHiddenCount(personal.hiddenCount)
    loadHistory(personal)
    setLibraryLoaded(true)
  }, [loadHistory])
  const loadLyrics = useCallback((id: string) => api.track(id).then(track => track.lyrics ?? ''), [])
  const ignoreSignOut = useCallback(() => undefined, [])
  const { status: libraryStatus, checkStatus, refresh, enqueue, report } = useServerSync({ enabled: Boolean(server), favorites, playlists, onLibrary: showServerLibrary, onError: setNotice, onSignedOut: server?.onSignedOut ?? ignoreSignOut })
  const userChanged = (user: ServerUser, message: string) => {
    server?.onUserChanged(user)
    setNotice(message)
    void checkStatus()
    refresh().catch(report)
  }
  // With a server, the owner looks after the shared library, and people with their own folder look after that.
  const canEdit = !server || (libraryStatus?.manages ?? (server.user.isAdmin || server.user.folder !== null))
  const canEditTrack = (track: Track | undefined) => canEdit && Boolean(track && !track.readOnly)
  const canChangeFiles = !server || (canEdit && Boolean(libraryStatus?.writable))
  const canImport = canChangeFiles
  const [showImport, setShowImport] = useState<'all' | 'folder' | null>(null)
  /** With a server, the owner can upload songs or choose another NAS folder. */
  const offersImport = !server || server.user.isAdmin || canImport
  const openImport = () => { if (server?.user.isAdmin) setShowImport('all'); else fileInputRef.current?.click() }
  const trackCounts = useMemo(() => { const counts = new Map<string, number>(); for (const track of tracks) counts.set(track.artist, (counts.get(track.artist) || 0) + 1); return counts }, [tracks])
  const uniqueAlbums = useMemo(() => Array.from(new Map(tracks.map(track => [track.album, track])).values()), [tracks])
  const uniqueArtists = useMemo(() => Array.from(new Set(tracks.map(track => track.artist))), [tracks])
  const results = useMemo(() => searchLibrary(isFiltering ? filterTracks(tracks, filters, favorites) : tracks, search), [tracks, search, filters, isFiltering, favorites])
  const visibleArtists = useMemo(() => libraryContext?.kind === 'artist' ? [libraryContext.value] : activeNav === 'Artists' ? uniqueArtists : activeNav === 'Search' && searchTab === 'artists' ? results.artists : [], [libraryContext, activeNav, uniqueArtists, searchTab, results])
  const showError = useCallback((message: string) => setNotice(message), [])
  const { artistImages, setArtistImage } = useArtistImages(visibleArtists, showError)
  const moodMixes = useMemo(() => Object.fromEntries(moodOptions.map(mood => [mood.id, buildMoodMix(tracks, mood.id, favorites)])) as Record<MoodKey, ReturnType<typeof buildMoodMix>>, [tracks, favorites])

  const isLocal = !server
  useEffect(() => { if (isLocal) writeStored('musync-favorites', favorites) }, [isLocal, favorites])
  useEffect(() => { if (isLocal) writeStored('musync-playlists', playlists) }, [isLocal, playlists])
  useEffect(() => { writeStored('musync-columns', customColumns) }, [customColumns])

  useEffect(() => {
    if (!isLocal) return
    let cancelled = false
    loadLocalTracks().then(async saved => {
      const restored = await Promise.all(saved.map(async (track, index) => {
        let updated = { ...track, addedAt: track.addedAt || Date.now() - index }
        if (track.file && track.fileName?.toLowerCase().endsWith('.mp3') && (!track.albumArtist || !track.trackCount || !track.discCount || !track.year || /^\d{4}$/.test(track.year))) {
          const tags = await readMp3Tags(track.file).catch(() => ({} as AudioTags))
          updated = {
            ...updated,
            albumArtist: updated.albumArtist || tags.albumArtist,
            trackCount: updated.trackCount || tags.trackCount,
            discCount: updated.discCount || tags.discCount,
            year: tags.year && tags.year.length > (updated.year || '').length ? tags.year : updated.year,
          }
        }
        if (updated.file && !updated.duration) updated = { ...updated, duration: await getAudioDuration(updated.file) }
        return updated
      }))
      await Promise.all(restored.filter((track, index) => track.addedAt !== saved[index].addedAt || track.duration !== saved[index].duration || track.albumArtist !== saved[index].albumArtist || track.trackCount !== saved[index].trackCount || track.discCount !== saved[index].discCount || track.year !== saved[index].year).map(track => saveLocalTrack(track).catch(() => undefined)))
      if (cancelled) return
      const cachedNas = readNasCache()
      const cachedNasIds = new Set(cachedNas.map(track => track.id))
      // A NAS song kept here only for its edits is gone once the NAS no longer lists it.
      const available = restored.filter(track => track.source !== 'nas' || track.file || !cachedNas.length || cachedNasIds.has(track.id))
      const availableIds = new Set(available.map(track => track.id))
      const cleaned = removeLegacyDemo(readStored<string[]>('musync-favorites', []), readStored<Playlist[]>('musync-playlists', []), new Set([...availableIds, ...cachedNasIds]))
      startTransition(() => {
        setTracks(current => [...available, ...current.filter(track => !availableIds.has(track.id))])
        setFavorites(cleaned.favorites)
        setPlaylists(cleaned.playlists)
        setLibraryLoaded(true)
      })
    }).catch(() => { if (!cancelled) setNotice('Musync could not open the songs saved in this browser. Try reloading the page.') })
    return () => { cancelled = true }
  }, [isLocal])

  const filteredTracks = useMemo(() => {
    if (activeNav === 'Search') return results.songs
    let list = tracks
    const favoriteIds = new Set(favorites)
    if (activeNav === 'Favorites') list = list.filter(track => favoriteIds.has(track.id))
    if (activeNav === 'NAS Library') list = list.filter(track => track.source === 'nas')
    if (libraryContext) list = list.filter(track => libraryContext.kind === 'album' ? track.album === libraryContext.value : track.artist === libraryContext.value)
    if (activeNav === 'Playlist' && activePlaylist) {
      const playlist = filledPlaylists.find(item => item.id === activePlaylist)
      const byId = new Map(tracks.map(track => [track.id, track]))
      list = playlist ? playlist.trackIds.map(id => byId.get(id)).filter((track): track is Track => Boolean(track)) : []
    }
    return isFiltering ? filterTracks(list, filters, favorites) : list
  }, [tracks, activeNav, favorites, activePlaylist, filledPlaylists, results, filters, isFiltering, libraryContext])

  const trackOrder: TrackOrder = activeNav === 'Playlist' && !libraryContext ? { by: 'asGiven' }
    : libraryContext?.kind === 'album' && albumOrder ? { by: 'album' }
    : activeNav === 'Songs' && !libraryContext && songsView === 'lastAdded' ? { by: 'added' }
    : { by: sortField, direction: sortDirection }
  const visibleTracks = orderTracks(filteredTracks, trackOrder)
  const tracksById = useMemo(() => new Map(tracks.map(track => [track.id, track])), [tracks])
  const tracksFor = (ids: string[]) => ids.map(id => tracksById.get(id)).filter((track): track is Track => Boolean(track))

  /** These pages have no song list, so filtered songs open in Songs. */
  const showSongList = () => { if (['Now Playing', 'Settings', 'Playlists', 'Cleanup'].includes(activeNav)) setActiveNav('Songs') }
  const changeFilters = (next: SongFilters) => { setFilters(next); if (activeFilters(next).length) showSongList() }

  const resetView = () => {
    setActivePlaylist(null); setLibraryContext(null); setPlaylistTarget(null); setMenuTrack(null); setSearch(''); setSearchText(''); setFilters(noFilters)
  }
  const navigate = (label: string) => {
    resetView()
    setActiveNav(label)
    if (label === 'Songs') setSongsView('alphabetical')
  }
  /** Filters in use stay on, and narrow the results. */
  const submitSearch = (value: string) => {
    const kept = filters
    resetView()
    setFilters(kept)
    setSearch(value); setSearchText(value); setSearchTab('songs'); setActiveNav('Search')
    window.scrollTo(0, 0)
  }
  const openSettings = () => { navigate('Settings'); window.scrollTo(0, 0); void checkStatus() }
  const openPlaylist = (id: string) => { resetView(); setActiveNav('Playlist'); setActivePlaylist(id) }
  const goToAlbum = (track: Track) => { resetView(); setActiveNav('Albums'); setLibraryContext({ kind: 'album', value: track.album }); setAlbumOrder(true) }
  const openArtist = (artist: string) => { resetView(); setActiveNav('Artists'); setLibraryContext({ kind: 'artist', value: artist }) }
  const goToArtist = (track: Track) => openArtist(track.artist)

  useBackButton({ nav: activeNav, playlist: activePlaylist, context: libraryContext, search }, searchTab, (view, tab) => {
    resetView()
    const playlistIsGone = view.nav === 'Playlist' && !playlists.some(playlist => playlist.id === view.playlist)
    setActiveNav(playlistIsGone ? 'Home' : view.nav)
    if (playlistIsGone) return
    setActivePlaylist(view.playlist)
    setLibraryContext(view.context)
    setSearch(view.search ?? ''); setSearchText(view.search ?? ''); setSearchTab(tab ?? 'songs')
  })

  /** The Save on this phone switch, shown on the Playlists page and in the sidebar as well as in Downloads. */
  // Outside the app the switch stays off, and a click says why instead of doing nothing.
  const downloadsSwitch = { on: Boolean(downloads.isAvailable && downloadStatus?.on), unavailable: !downloads.isAvailable, disabled: downloads.isAvailable && (!downloadStatus || downloadStatus.offline),
              note: !downloads.isAvailable ? 'Saving songs for listening without a connection works in the Musync Android app.' : downloadStatus?.offline ? 'You’re offline, so this can’t be changed until you reconnect.' : downloadSummary(downloadStatus, downloads.ids),
              onChange: (on: boolean) => !downloads.isAvailable ? showToast({ text: 'Offline download is only available on mobile', isNew: false }) : on ? downloads.setOn(true) : setConfirmsDownloadsOff(true) }

  const cacheNasTracks = (cached: Track[]) => {
    if (!writeNasCache(cached)) setNotice('This browser is out of storage space, so your NAS song list could not be saved. Connect again after reloading.')
  }
  const persistTrack = (track: Track) => saveLocalTrack(track).then(() => undefined, () => setNotice(`“${track.title}” could not be saved in this browser. It may be out of storage space.`))

  /** Write changed tags into the song's MP3, if this browser holds one. */
  const withTags = async (track: Track, changes: AudioTags): Promise<Track> => {
    if (!track.file || !isMp3(track) || !Object.keys(changes).length) return track
    try {
      return { ...track, file: await writeMp3Tags(track.file, changes) }
    } catch {
      setNotice(`“${track.title}” was updated in Musync, but its MP3 file was left unchanged because its tags could not be rewritten safely.`)
      return track
    }
  }
  const commitTracks = async (updated: Track[]) => {
    const byId = new Map(updated.map(track => [track.id, track]))
    // A server's reply has no ratings in it; keep the ones shown here.
    setTracks(current => current.map(track => { const changed = byId.get(track.id); return !changed ? track : server ? { ...changed, rating: track.rating } : changed }))
    if (server) return
    await Promise.all(updated.map(persistTrack))
    if (!updateNasCache(updated)) setNotice('This browser is out of storage space, so some changes may be lost after reloading.')
  }

  /** Make the same tag or cover changes to some songs, and save them where this library lives. */
  const applyChanges = async (targets: Track[], changes: AudioTags) => {
    if (!targets.length || !Object.keys(changes).length) return
    if (server) {
      try {
        const { tracks: updated, problem } = await enqueue(() => api.editTracks(targets.map(track => track.id), changes))
        await commitTracks(updated)
        if (problem) setNotice(problem)
      } catch (error) { report(error) }
      return
    }
    await commitTracks(await Promise.all(targets.map(track => withTags({ ...track, ...changes }, changes))))
  }

  const rateTrack = (id: string, rating: number) => {
    const track = tracksById.get(id)
    if (!track) return
    if (!server) { void applyChanges([track], { rating: rating ? String(rating) : '' }); return }
    setTracks(current => current.map(item => item.id === id ? { ...item, rating: rating ? String(rating) : undefined } : item))
    enqueue(() => api.rate(id, rating)).catch(error => { report(error); refresh().catch(() => undefined) })
  }

  const addSampleSongs = async () => {
    const samples = createSampleTracks()
    await Promise.all(samples.map(persistTrack))
    setTracks(current => [...samples, ...current.filter(track => !samples.some(sample => sample.id === track.id))])
  }

  const titleOf = (trackIds: string[]) => tracks.find(track => track.id === trackIds[0])?.title
  const removeFromQueue = (ids: string[]) => {
    const before = player.queue
    const shown = tracksFor(ids).length
    if (shown) showToast(removedMessage('the queue', shown, titleOf(ids)), () => player.restoreQueued(before, ids))
    player.removeQueued(ids)
  }
  const addToQueue = (trackIds: string[]) => {
    if (trackIds.length) showToast(addedMessage('the queue', player.queue, trackIds, titleOf(trackIds)))
    player.enqueue(trackIds)
  }
  const enqueueTracks = (trackIds: string[]) => {
    addToQueue(trackIds)
    setSelectedTrackIds([])
    setMenuTrack(null)
  }

  const toggleTrackSelection = (trackId: string) => {
    setSelectedTrackIds(current => current.includes(trackId) ? current.filter(id => id !== trackId) : [...current, trackId])
  }

  const selectTracks = (trackIds: string[], selected: boolean) => {
    setSelectedTrackIds(current => selected
      ? [...new Set([...current, ...trackIds])]
      : current.filter(id => !trackIds.includes(id)))
  }

  const saveTracksToPlaylist = (playlistId: string, trackIds: string[]) => {
    const saved = playlists.find(playlist => playlist.id === playlistId)
    if (saved && trackIds.length) showToast(addedMessage(saved.name, saved.trackIds, trackIds, titleOf(trackIds)))
    setPlaylists(current => current.map(playlist => playlist.id === playlistId
      ? { ...playlist, trackIds: [...new Set([...playlist.trackIds, ...trackIds])] }
      : playlist))
    setSelectedTrackIds([])
  }

  const reorderPlaylistTracks = (playlistId: string, sourceId: string, targetId: string, placeAfter = false) => {
    setPlaylists(current => current.map(playlist => playlist.id === playlistId ? { ...playlist, trackIds: moveId(playlist.trackIds, sourceId, targetId, placeAfter) } : playlist))
  }
  const removeFromPlaylist = (playlistId: string, trackIds: string[]) => {
    const removed = new Set(trackIds)
    const before = playlists.find(playlist => playlist.id === playlistId)
    if (before) showToast(removedMessage(before.name, trackIds.length, titleOf(trackIds)), () => setPlaylists(current => current.map(playlist => playlist.id === playlistId ? { ...playlist, trackIds: restoreIds(playlist.trackIds, before.trackIds, trackIds) } : playlist)))
    setPlaylists(current => current.map(playlist => playlist.id === playlistId ? { ...playlist, trackIds: playlist.trackIds.filter(id => !removed.has(id)) } : playlist))
    setSelectedTrackIds([])
    setMenuTrack(null)
  }

  const mergeMissingMetadata = async (track: Track, match: MetadataMatch) => {
    const updated: Track = { ...track }
    const changes: AudioTags = {}
    for (const key of ['title', 'artist', 'albumArtist', 'album', 'year', 'genre', 'trackNumber', 'trackCount', 'discNumber', 'discCount', 'composer', 'notes'] as const) {
      const found = match[key]
      if (found?.trim() && isMissingMetadata(updated[key])) {
        updated[key] = found.trim()
        changes[key] = updated[key]
      }
    }
    if (!Object.keys(changes).length) return false
    await applyChanges([track], changes)
    return true
  }

  const scanMissingMetadata = async (trackIds: string[]) => {
    const selected = tracks.filter(track => trackIds.includes(track.id) && canEditTrack(track))
    if (!selected.length || metadataScanning) return
    setMetadataScanning(true)
    setMetadataScanStatus(`Scanning ${selected.length} song${selected.length === 1 ? '' : 's'}…`)
    let updatedCount = 0
    let matchedCount = 0
    let failedCount = 0
    try {
      for (let index = 0; index < selected.length; index += 1) {
        const track = selected[index]
        setMetadataScanStatus(`Checking ${index + 1} of ${selected.length}: ${track.title}`)
        try {
          const match = await findMetadataMatch(track)
          if (match) { matchedCount += 1; if (await mergeMissingMetadata(track, match)) updatedCount += 1 }
        } catch { failedCount += 1 }
      }
      const unmatchedCount = selected.length - matchedCount - failedCount
      setMetadataScanStatus(`${updatedCount} updated · ${matchedCount} matched${unmatchedCount ? ` · ${unmatchedCount} no confident match` : ''}${failedCount ? ` · ${failedCount} lookup${failedCount === 1 ? '' : 's'} failed` : ''}`)
    } finally { setMetadataScanning(false) }
  }

  const saveAlbumArtwork = async (cover: string) => {
    if (!editingAlbum) return
    const matching = tracks.filter(track => track.album === editingAlbum.album && canEditTrack(track))
    setEditingAlbum(null)
    await applyChanges(matching, { cover })
  }

  const saveTrackEdits = async (draft: SongDraft) => {
    if (!editingTrack) return
    setEditingTrack(null)
    const changes = changedTags(editingTrack, draft)
    if (server && changes.rating !== undefined) {
      rateTrack(editingTrack.id, ratingOf({ ...editingTrack, rating: changes.rating }))
      delete changes.rating
    }
    await applyChanges([editingTrack], changes)
  }

  const updateTrackCell = async (trackId: string, field: EditableField, value: string) => {
    const track = tracksById.get(trackId)
    if (track && canEditTrack(track) && (track[field] || '') !== value) await applyChanges([track], { [field]: value })
  }

  const toggleFavorite = (id: string) => {
    setFavorites(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
  }

  const createPlaylist = (name: string) => {
    if (newPlaylistTrackIds?.length) showToast(addedMessage(name, [], newPlaylistTrackIds, titleOf(newPlaylistTrackIds)))
    setPlaylists(current => [...current, { id: `p${Date.now()}`, name, trackIds: newPlaylistTrackIds || [] }])
    setNewPlaylistTrackIds(null)
  }
  const saveSmartPlaylist = (name: string, rules: SmartRules) => {
    const id = smartDraft?.id ?? `s${Date.now()}`
    setPlaylists(current => current.some(playlist => playlist.id === id) ? current.map(playlist => playlist.id === id ? { ...playlist, name, rules } : playlist) : [...current, { id, name, trackIds: [], rules }])
    setSmartDraft(null)
    openPlaylist(id)
  }
  const createPlaylistForTracks = (trackIds: string[]) => { setPlaylistTarget(null); setNewPlaylistTrackIds(trackIds) }

  const playMood = (moodId: MoodKey) => {
    const mix = buildMoodMix(tracks, moodId, favorites, 12, true)
    if (!mix.tracks.length) return
    player.playAll(mix.tracks)
    setNotice('')
    setPlayingMix({ name: `${moodOptions.find(option => option.id === moodId)!.name} mix`, trackIds: mix.tracks.map(track => track.id) })
  }
  const saveMix = (mix: { name: string; trackIds: string[] }) => {
    const names = new Set(playlists.map(playlist => playlist.name))
    let name = mix.name
    for (let copy = 2; names.has(name); copy += 1) name = `${mix.name} ${copy}`
    setPlaylists(current => [...current, { id: createMoodPlaylistId(), name, trackIds: mix.trackIds }])
    setPlayingMix(null)
    setNotice(`“${name}” was saved to your playlists.`)
  }
  useEffect(() => {
    if (!playingMix) return
    const timer = window.setTimeout(() => setPlayingMix(null), 10000)
    return () => window.clearTimeout(timer)
  }, [playingMix])

  const addToPlaylist = (playlistId: string, trackId: string) => {
    saveTracksToPlaylist(playlistId, [trackId])
    setPlaylistTarget(null)
    setMenuTrack(null)
  }

  const uploadTrackToNas = async (track: Track) => {
    const baseUrl = nasApiBaseUrl.trim().replace(/\/$/, '')
    if (!baseUrl || !track.file || track.source === 'nas') return
    const form = new FormData()
    form.append('file', track.file, track.fileName || `${track.title}.mp3`)
    form.append('title', track.title)
    form.append('artist', track.artist)
    form.append('album', track.album)
    form.append('duration', String(track.duration))
    if (track.albumArtist) form.append('albumArtist', track.albumArtist)
    if (track.year) { form.append('year', track.year); form.append('releaseDate', track.year) }
    if (track.genre) form.append('genre', track.genre)
    if (track.trackNumber) form.append('trackNumber', track.trackNumber)
    if (track.trackCount) form.append('trackCount', track.trackCount)
    if (track.discNumber) form.append('discNumber', track.discNumber)
    if (track.discCount) form.append('discCount', track.discCount)
    if (track.composer) form.append('composer', track.composer)
    if (track.notes) form.append('notes', track.notes)
    for (const key of ['publisher', 'copyright', 'language', 'isrc', 'mood', 'bpm', 'musicalKey', 'rating', 'lyrics'] as const) if (track[key]) form.append(key, track[key]!)
    if (track.cover.startsWith('data:image/')) form.append('cover', track.cover)
    const response = await fetch(`${baseUrl}/tracks`, {
      method: 'POST',
      headers: nasApiToken ? { Authorization: `Bearer ${nasApiToken}` } : undefined,
      body: form,
    })
    if (!response.ok) throw new Error(`Upload failed (${response.status})`)
    const result = await response.json() as { id?: string | number; url?: string }
    if (result.id === undefined || !result.url) throw new Error('Upload API must return { id, url }.')
    const updated: Track = { ...track, source: 'nas', remoteId: String(result.id), audioUrl: result.url }
    await saveLocalTrack(updated).catch(() => undefined)
    setTracks(current => current.map(item => item.id === track.id ? updated : item))
    cacheNasTracks([...readNasCache().filter(item => item.id !== updated.id), updated])
  }

  const uploadTracksToNas = async (trackIds: string[]) => {
    if (!nasApiBaseUrl.trim()) {
      setNasStatus('Set the custom NAS API URL before uploading.')
      setShowNas(true)
      return
    }
    const local = tracks.filter(track => trackIds.includes(track.id) && track.source !== 'nas' && track.file)
    let uploaded = 0
    let failed = 0
    for (const track of local) {
      try { await uploadTrackToNas(track); uploaded += 1 }
      catch (error) { failed += 1; setNasStatus(error instanceof Error ? error.message : 'NAS upload failed') }
    }
    setNasStatus(failed ? `${uploaded} uploaded; ${failed} failed. Check the NAS API connection.` : `${uploaded} song${uploaded === 1 ? '' : 's'} uploaded to Synology`)
    setSelectedTrackIds([])
  }

  const connectNas = async () => {
    const baseUrl = nasApiBaseUrl.trim().replace(/\/$/, '')
    const sourceUrl = baseUrl ? `${baseUrl}/library.json` : manifestUrl.trim()
    if (!sourceUrl) return
    setConnecting(true)
    setNasStatus('Connecting…')
    try {
      const response = await fetch(sourceUrl, { headers: nasApiToken ? { Authorization: `Bearer ${nasApiToken}` } : undefined })
      if (!response.ok) throw new Error(`Server returned ${response.status}`)
      const manifest = await response.json() as LibraryManifest
      if (!Array.isArray(manifest.tracks)) throw new Error('Manifest needs a tracks array')
      const synced: Track[] = manifest.tracks.filter(item => item.title && item.url).map((item, index) => ({
        id: `nas-${item.id || index}-${item.url}`, remoteId: String(item.id || item.url), title: item.title, artist: item.artist || 'Unknown artist', album: item.album || 'NAS Library',
        albumArtist: item.albumArtist, year: item.releaseDate || item.year, genre: item.genre, trackNumber: item.trackNumber, trackCount: item.trackCount, discNumber: item.discNumber, discCount: item.discCount, composer: item.composer, notes: item.notes, publisher: item.publisher, copyright: item.copyright, language: item.language, isrc: item.isrc, mood: item.mood, bpm: item.bpm, musicalKey: item.musicalKey, rating: item.rating, lyrics: item.lyrics,
        duration: item.duration || 0, cover: item.cover || covers[index % covers.length], audioUrl: item.url, source: 'nas', addedAt: item.addedAt || tracks.find(track => track.remoteId === String(item.id || item.url))?.addedAt || Date.now() + (manifest.tracks.length - index),
      }))
      if (!synced.length) throw new Error('No playable tracks found')
      const { tracks: reconciled, replacedIds } = reconcileNasTracks(synced, tracks)
      cacheNasTracks(reconciled)
      setTracks(current => [...reconciled, ...current.filter(track => track.source !== 'nas')])
      if (replacedIds.size) {
        const swap = (ids: string[]) => replaceIds(ids, replacedIds)
        setFavorites(swap)
        setPlaylists(current => current.map(playlist => ({ ...playlist, trackIds: swap(playlist.trackIds) })))
        player.replaceTrackIds(swap)
        listening.replaceTrackIds(replacedIds)
      }
      if (baseUrl) writeStored('musync-nas-api', baseUrl)
      else writeStored('musync-manifest-url', manifestUrl.trim())
      setNasStatus(`${synced.length} tracks connected`)
      navigate('NAS Library')
      setShowNas(false)
    } catch (error) {
      setNasStatus(error instanceof Error ? error.message : 'Could not connect')
    } finally {
      setConnecting(false)
    }
  }

  const exportPlaylist = (playlistId: string) => {
    const playlist = filledPlaylists.find(item => item.id === playlistId)
    if (!playlist) return
    const content = JSON.stringify({ name: playlist.name, tracks: tracksFor(playlist.trackIds).map(({ title, artist, album, duration, cover, audioUrl }) => ({ title, artist, album, duration, cover, url: audioUrl })) }, null, 2)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
    link.download = `${playlist.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.json`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const importPlaylist = async (file: File | undefined) => {
    if (!file) return
    try {
      const data = JSON.parse(await file.text()) as { name?: string; tracks?: Array<{ title: string; artist?: string; album?: string; duration?: number; cover?: string; url?: string }> }
      if (!Array.isArray(data.tracks)) throw new Error('This file does not contain a tracks list.')
      if (server) {
        const key = (song: { title: string; artist?: string; album?: string }) => [song.title, song.artist || 'Unknown artist', song.album || 'Unknown album'].join('\n').toLocaleLowerCase()
        const known = new Map(tracks.map(track => [key(track), track.id]))
        const matches = data.tracks.map(song => known.get(key(song))).filter((id): id is string => Boolean(id))
        if (!matches.length) throw new Error('None of the songs in that playlist are in your library.')
        const id = `p${Date.now()}`
        setPlaylists(current => [...current, { id, name: data.name || file.name.replace(/\.json$/i, ''), trackIds: [...new Set(matches)] }])
        openPlaylist(id)
        if (matches.length < data.tracks.length) setNotice(`${data.tracks.length - matches.length} of ${data.tracks.length} songs were not found in your library and were left out.`)
        return
      }
      const imported: Track[] = data.tracks.filter(track => track.title && track.url).map((track, index) => ({
        id: `pl-${Date.now()}-${index}`, title: track.title, artist: track.artist || 'Unknown artist', album: track.album || 'Imported playlist',
        duration: track.duration || 0, cover: track.cover || covers[index % covers.length], audioUrl: track.url, source: 'playlist', addedAt: Date.now() - index,
      }))
      const id = `p${Date.now()}`
      if (!imported.length) throw new Error('No playable tracks found. Playlist entries need a url field.')
      await Promise.all(imported.map(persistTrack))
      setTracks(current => [...imported, ...current])
      setPlaylists(current => [...current, { id, name: data.name || file.name.replace(/\.json$/i, ''), trackIds: imported.map(track => track.id) }])
      openPlaylist(id)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not import playlist.')
    }
  }

  const uploadFiles = async (files: File[]) => {
    let added = 0
    let problem = ''
    for (const [index, file] of files.entries()) {
      setNotice(`Adding ${index + 1} of ${files.length}: ${file.name}`)
      try { await api.upload(file); added += 1 } catch (error) { problem = `${file.name}: ${errorMessage(error)}` }
    }
    try {
      if (added) { await api.finishUpload(); await refresh(); await checkStatus() }
      setNotice(problem ? `${added} of ${files.length} songs added. ${problem}` : `${added} ${added === 1 ? 'song' : 'songs'} added to your music folder.`)
      if (added) { navigate('Songs'); setSongsView('lastAdded') }
    } catch (error) { report(error) }
  }

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return
    if (server) return uploadFiles(Array.from(files))
    const imported = await Promise.all(Array.from(files).filter(file => file.type.startsWith('audio/')).map(async (file, index) => {
      const tags: AudioTags = file.name.toLowerCase().endsWith('.mp3') ? await readMp3Tags(file).catch(() => ({})) : {}
      const title = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ')
      return {
        id: `local-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
        title: tags.title || title,
        artist: tags.artist || 'Unknown artist',
        album: tags.album || 'Unknown album',
        albumArtist: tags.albumArtist,
        year: tags.year,
        genre: tags.genre,
        trackNumber: tags.trackNumber,
        trackCount: tags.trackCount,
        discNumber: tags.discNumber,
        discCount: tags.discCount,
        composer: tags.composer,
        notes: tags.notes,
        publisher: tags.publisher, copyright: tags.copyright, language: tags.language, isrc: tags.isrc,
        mood: tags.mood, bpm: tags.bpm, musicalKey: tags.musicalKey, rating: tags.rating, lyrics: tags.lyrics,
        duration: await getAudioDuration(file),
        cover: tags.cover || covers[index % covers.length],
        file,
        fileName: file.name,
        source: 'local' as const,
        added: true,
        addedAt: Date.now() + files.length - index,
      }
    }))
    await Promise.all(imported.map(persistTrack))
    setTracks(current => [...imported, ...current])
    navigate('Songs')
    setSongsView('lastAdded')
    if (nasApiBaseUrl.trim()) {
      setNasStatus(`Uploading ${imported.length} song${imported.length === 1 ? '' : 's'} to Synology…`)
      void Promise.all(imported.map(track => uploadTrackToNas(track).catch(error => setNasStatus(error instanceof Error ? error.message : 'NAS upload failed')))).then(() => setNasStatus('Upload complete'))
    }
  }

  const beginEditTrack = (id: string) => {
    setMenuTrack(null)
    // The server leaves lyrics out of the song list, so fetch the full details first.
    if (server) api.track(id).then(track => setEditingTrack({ ...track, rating: tracksById.get(id)?.rating })).catch(report)
    else setEditingTrack(tracksById.get(id) || null)
  }

  const downloadTrack = (track: Track) => {
    const saveBlob = (blob: Blob) => {
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = track.fileName || `${track.title}.mp3`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }
    if (track.file) saveBlob(track.file)
    else if (track.audioUrl) void fetch(track.audioUrl).then(response => {
      if (!response.ok) throw new Error('Download failed')
      return response.blob()
    }).then(saveBlob).catch(() => window.open(track.audioUrl, '_blank', 'noopener,noreferrer'))
  }

  /** Take songs out of everything shown here. */
  const forgetTracks = (removed: ReadonlySet<string>) => {
    player.removeFromPlayback(removed)
    setSelectedTrackIds(current => current.filter(id => !removed.has(id)))
    setTracks(current => current.filter(track => !removed.has(track.id)))
  }

  const hideTracks = (ids: string[]) => {
    forgetTracks(new Set(ids))
    setHiddenCount(count => count + ids.length)
    enqueue(() => api.hide(ids)).catch(error => { report(error); refresh().catch(() => undefined) })
  }

  /** Delete music files from the NAS through the Musync server. */
  const deleteFiles = async (ids: string[]) => {
    try {
      const { deleted, problem } = await enqueue(() => api.deleteFiles(ids))
      forgetTracks(new Set(deleted))
      if (problem) setNotice(`${deleted.length} of ${ids.length} deleted. ${problem}`)
      await refresh()
    } catch (error) { report(error) }
  }

  const mergeDuplicates = async (keep: Track, others: Track[], how: 'hide' | 'delete') => {
    try {
      const { deleted, problem } = await enqueue(() => api.merge(keep.id, others.map(track => track.id), how))
      forgetTracks(new Set(deleted))
      await refresh()
      setNotice(problem ? `${deleted.length} of ${others.length} deleted. ${problem}` : `Kept one copy of “${keep.title}”.`)
    } catch (error) { report(error) }
  }
  const renameAll = async (edits: { tracks: Track[]; changes: AudioTags }[]) => { for (const edit of edits) await applyChanges(edit.tracks, edit.changes) }

  /** Without a server: remove songs from this browser, and from a connected NAS API. */
  const deleteTracks = async (requested: Track[]) => {
    const baseUrl = nasApiBaseUrl.trim().replace(/\/$/, '')
    const removed = new Set<string>()
    let problem = ''
    for (const track of requested) {
      try {
        if (track.source === 'nas' && baseUrl) {
          const response = await fetch(`${baseUrl}/tracks/${encodeURIComponent(track.remoteId || track.id)}`, { method: 'DELETE', headers: nasApiToken ? { Authorization: `Bearer ${nasApiToken}` } : undefined })
          if (!response.ok && response.status !== 404) throw new Error(`The NAS returned an error (${response.status}).`)
        }
        await deleteLocalTrack(track.id)
        removed.add(track.id)
      } catch (error) { problem = errorMessage(error) }
    }
    forgetTracks(removed)
    setFavorites(current => current.filter(id => !removed.has(id)))
    setPlaylists(current => current.map(playlist => ({ ...playlist, trackIds: playlist.trackIds.filter(id => !removed.has(id)) })))
    cacheNasTracks(readNasCache().filter(track => !removed.has(track.id)))
    if (problem) setNotice(`${removed.size} of ${requested.length} deleted. ${problem}`)
  }

  const confirmRemoval = (kind: RemovalKind) => {
    const requested = tracksFor(deleteRequestIds)
    setDeleteRequestIds([])
    if (kind === 'hide') hideTracks(requested.map(track => track.id))
    else if (server) void deleteFiles(requested.map(track => track.id))
    else void deleteTracks(requested)
  }

  const requestRemoveTracks = (ids: string[]) => {
    setMenuTrack(null)
    setDeleteRequestIds([...new Set(ids)].filter(id => tracks.some(track => track.id === id)))
  }

  const sortBy = (field: SortField) => {
    const isCurrent = sortField === field && trackOrder.by === field
    setAlbumOrder(false)
    const first = field === 'rating' ? 'desc' : 'asc'
    setSortDirection(!isCurrent ? first : sortDirection === 'asc' ? 'desc' : 'asc')
    setSortField(field)
  }

  const removeLabel = !server ? 'Delete' : canChangeFiles ? 'Hide or delete' : 'Hide'
  const openedPlaylist = activeNav === 'Playlist' ? filledPlaylists.find(item => item.id === activePlaylist) : undefined
  const tableProps = {
    isUnavailable,
    favorites, currentId, isPlaying, menuTrack, playlists: manualPlaylists, playlistTarget, addToPlaylist, customColumns, sortDirection, metadataScanning, metadataScanStatus,
    sortField: trackOrder.by === 'album' ? null : sortField,
    selectedIds: selectedTrackIds,
    onFavorite: toggleFavorite,
    onMenu: setMenuTrack,
    onRemove: (id: string) => requestRemoveTracks([id]),
    onEdit: canEdit ? beginEditTrack : undefined,
    onRate: rateTrack,
    onRemoveFromPlaylist: openedPlaylist && !openedPlaylist.rules ? (ids: string[]) => removeFromPlaylist(openedPlaylist.id, ids) : undefined,
    onDownload: downloadTrack,
    onPlayNext: (id: string) => { player.playNext(id); showToast(playsNextMessage(titleOf([id]) ?? '')); setMenuTrack(null) },
    onEnqueue: (id: string) => { addToQueue([id]); setMenuTrack(null) },
    onGoToAlbum: goToAlbum,
    onGoToArtist: goToArtist,
    onAddToPlaylist: (id: string | null) => { setPlaylistTarget(id); setMenuTrack(null) },
    onCustomColumnsChange: setCustomColumns,
    onSort: sortBy,
    onUpdateMetadata: canEdit ? updateTrackCell : undefined,
    onScanMissingMetadata: canEdit ? scanMissingMetadata : undefined,
    onSelectTrack: toggleTrackSelection,
    onSelectAll: selectTracks,
    onQueueSelected: enqueueTracks,
    onDeleteSelected: requestRemoveTracks,
    onSaveSelected: saveTracksToPlaylist,
    onCreatePlaylist: (id: string) => createPlaylistForTracks([id]),
    onCreatePlaylistSelected: createPlaylistForTracks,
    onUploadSelected: server ? undefined : uploadTracksToNas,
    removeLabel,
  }

  const title = libraryContext?.value ?? (activeNav === 'Playlist'
    ? openedPlaylist?.name ?? 'Playlist'
    : activeNav)

  const songCount = `${tracks.length.toLocaleString()} ${tracks.length === 1 ? 'song' : 'songs'}`
  const showsWelcome = activeNav === 'Home' && !isSearching && !tracks.length
  const sidebarStatus = !server ? (nasApiBaseUrl ? nasStatus : songCount)
    : libraryStatus?.scanning ? `Scanning ${libraryStatus.checked.toLocaleString()} of ${libraryStatus.total.toLocaleString()}`
    : libraryStatus?.error ? 'Scan problem. Open settings.' : songCount

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'sidebar-collapsed' : ''} ${isOffline ? 'is-offline' : ''}`}>
      <audio ref={audioRef} {...audioProps}/>
      <Sidebar collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebar} activeNav={activeNav} activePlaylist={activePlaylist} playlists={downloadsFirst(playlists)} favoriteCount={tracksFor(favorites).length} libraryStatus={sidebarStatus} accountName={server?.user.username} onOpenSettings={openSettings} onNavigate={navigate} onOpenPlaylist={openPlaylist} onDeletePlaylist={setDeletingPlaylist} onCreatePlaylist={() => setNewPlaylistTrackIds([])} onImportPlaylist={file => void importPlaylist(file)} onExportPlaylist={exportPlaylist} downloadsSwitch={downloadsSwitch}/>

      <main className="main-area">
        {isOffline && <div className="offline-banner" role="status"><WifiOff size={15}/><strong>You’re offline</strong><span className="offline-long">Only songs saved on this phone can play. Changes can’t be saved until you reconnect.</span><span className="offline-short">Only saved songs can play</span></div>}
        <TopBar accountName={server?.user.username} onOpenSettings={openSettings} isSettings={activeNav === 'Settings'} onGoHome={() => { navigate('Home'); window.scrollTo(0, 0) }} title={title} searchText={searchText} onSearchText={setSearchText} onSubmitSearch={submitSearch} artistImages={artistImages} onOpenAlbum={goToAlbum} onOpenArtist={openArtist} onPlaySong={player.playTrack} filters={filters} onFilter={changeFilters} tracks={tracks} matchCount={visibleTracks.length} onConnectNas={server ? undefined : () => setShowNas(true)} onImport={offersImport ? openImport : undefined} onChooseFolder={server && !server.user.isAdmin && server.user.profile !== null ? chooseFolder : undefined}/>
        <input ref={fileInputRef} type="file" accept="audio/*" multiple hidden onChange={event => { void importFiles(event.target.files); event.target.value = '' }} />

        <div className="content-scroll">
          {activeNav !== 'Now Playing' && <FilterChips filters={filters} onChange={changeFilters} onSaveAsPlaylist={showsResults ? undefined : () => setSmartDraft({ rules: { ...noRules, filters } })}/>}
          {server && activeNav === 'Settings' ? <SettingsPage downloads={downloads.isAvailable && downloadStatus ? { mobileData: downloadStatus.mobileData, onChange: downloads.setMobileData } : undefined} user={server.user} status={libraryStatus} hiddenCount={hiddenCount} onScan={() => api.scan().then(checkStatus)} onChangeSettings={settings => api.changeSettings(settings).then(checkStatus)} onRestoreHidden={ids => enqueue(() => ids ? api.restoreHidden(ids) : api.unhideAll()).then(refresh)} onChooseFolder={chooseFolder} onFolderUnlinked={user => userChanged(user, 'Musync no longer uses that folder.')} onOpenCleanup={() => { navigate('Cleanup'); window.scrollTo(0, 0) }} onSignOut={() => { api.signOut().then(server.onSignedOut).catch(report) }} onMessage={setNotice}/>
          : server && activeNav === 'Cleanup' ? <CleanupPage tracks={tracks.filter(track => !track.readOnly)} canDelete={canChangeFiles} storageKey={`musync-cleanup-fine-${server.user.id}`} scanning={metadataScanning} scanStatus={metadataScanStatus} onPlay={track => player.playTrack(track, [track])} onEdit={beginEditTrack} onFindDetails={ids => void scanMissingMetadata(ids)} onMerge={mergeDuplicates} onRename={renameAll}/>
          : activeNav === 'Playlists' ? <PlaylistsPage playlists={downloadsFirst(filledPlaylists).map(playlist => { const songs = tracksFor(playlist.trackIds); return { playlist, count: songs.length, cover: songs[0]?.cover } })} favoriteCount={tracksFor(favorites).length} onOpenFavorites={() => navigate('Favorites')} onOpenNasLibrary={server ? undefined : () => navigate('NAS Library')} onOpen={openPlaylist} onCreate={() => setNewPlaylistTrackIds([])} onImport={file => void importPlaylist(file)} onExport={exportPlaylist} onDelete={setDeletingPlaylist}
            downloadsSwitch={downloadsSwitch}/>
          : activeNav === 'Home' && !isSearching && tracks.length > 0 ? <Home tracks={tracks} player={player} isUnavailable={isUnavailable} recentTracks={listening.recentTracks} mostPlayedTracks={listening.mostPlayedTracks} category={listening.homeCategory} categoryTracks={listening.homeCategoryTracks} season={listening.activeMemorySeason?.name} moodMixes={moodMixes} measuring={libraryStatus?.tagging.measuring ?? 0} onSelectCategory={listening.selectHomeCategory} onPlayMood={playMood} onGoToAlbum={goToAlbum} onGoToArtist={goToArtist} onShowLastAdded={() => { navigate('Songs'); setSongsView('lastAdded') }} songMenu={tableProps} favorites={favorites} onFavorite={toggleFavorite}/>
          : showsWelcome ? (libraryLoaded && (!server || libraryStatus) && <Welcome name={server?.user.username} status={libraryStatus} hiddenCount={hiddenCount} onUpload={canImport ? () => fileInputRef.current?.click() : undefined} onChooseFolder={server?.user.isAdmin ? () => setShowImport('folder') : server && server.user.profile !== null ? chooseFolder : undefined} onScan={server && canEdit ? () => api.scan().then(checkStatus).catch(report) : undefined} onConnectNas={server ? undefined : () => setShowNas(true)} onTrySamples={server ? undefined : () => void addSampleSongs()} onOpenSettings={server ? openSettings : undefined}/>) : <>
            {activeNav !== 'Now Playing' && !libraryContext && (activeNav !== 'Home' || isSearching) && <section className="page-heading">
              <div><span className="section-kicker">{activeNav === 'Favorites' ? 'THE ONES YOU LOVE' : activeNav === 'Playlist' ? 'YOUR COLLECTION' : 'EXPLORE YOUR COLLECTION'}</span><h1>{showsResults ? 'Search results' : isFiltering && activeNav === 'Home' ? 'Filtered songs' : title}</h1><p>{showsResults ? `For “${search}”${isFiltering ? ', with your filters' : ''}` : `${visibleTracks.length} ${visibleTracks.length === 1 ? 'track' : 'tracks'} ${isFiltering ? 'matching your filters' : 'in your collection'}${openedPlaylist && !openedPlaylist.rules ? ' · Drag songs to reorder' : ''}`}</p>{openedPlaylist?.rules && <p className="smart-rules"><ListFilter size={13}/> {describeRules(readRules(openedPlaylist.rules))}</p>}</div>
              <div className="heading-actions">{openedPlaylist && <>{openedPlaylist.rules ? <button className="icon-button" onClick={() => setSmartDraft({ id: openedPlaylist.id, name: openedPlaylist.name, rules: readRules(openedPlaylist.rules) })} aria-label="Edit smart playlist" title="Edit smart playlist"><Pencil size={15}/></button> : !isDownloads(openedPlaylist) && <button className="icon-button" onClick={() => setRenamingPlaylist(openedPlaylist)} aria-label="Rename playlist" title="Rename playlist"><Pencil size={15}/></button>}{server && !isDownloads(openedPlaylist) && visibleTracks.length > 0 && <button className="icon-button" onClick={() => saveTracksToPlaylist(DOWNLOADS_ID, visibleTracks.map(track => track.id))} aria-label="Add all to Downloads" title="Add all to Downloads"><ArrowDownToLine size={15}/></button>}{!isDownloads(openedPlaylist) && <button className="icon-button" onClick={() => setDeletingPlaylist(openedPlaylist)} aria-label="Delete playlist" title="Delete playlist"><Trash2 size={15}/></button>}</>}{activeNav === 'Songs' && !libraryContext && <div className="songs-view-toggle" role="group" aria-label="Song sort order"><button className={songsView === 'alphabetical' ? 'active' : ''} aria-pressed={songsView === 'alphabetical'} onClick={() => { setSongsView('alphabetical'); setSortField('title'); setSortDirection('asc') }}>Alphabetical</button><button className={songsView === 'lastAdded' ? 'active' : ''} aria-pressed={songsView === 'lastAdded'} onClick={() => setSongsView('lastAdded')}>Last added</button></div>}{(!showsResults || (searchTab === 'songs' && visibleTracks.length > 0)) && <><button title="Shuffle" aria-label="Shuffle" className="secondary-button shuffle-all" onClick={() => player.shuffleAll(visibleTracks)}><Shuffle size={14}/> Shuffle</button><button title="Play all" aria-label="Play all" className="primary-button compact" onClick={() => player.playAll(visibleTracks)}><Play size={15} fill="currentColor"/> Play all</button></>}</div>
            </section>}
            {isDownloads(openedPlaylist) && !showsResults && <DownloadsBar status={downloadStatus} isAvailable={downloads.isAvailable} ids={downloads.ids} onSwitch={on => on ? downloads.setOn(true) : setConfirmsDownloadsOff(true)}/>}
            {activeNav === 'Now Playing' && currentTrack ? <NowPlaying player={player} currentTrack={currentTrack} isFavorite={favorites.includes(currentTrack.id)} onFavorite={toggleFavorite} onGoToAlbum={goToAlbum} onGoToArtist={goToArtist} onRate={rateTrack} playlists={manualPlaylists} onDownload={downloadTrack} onSaveToPlaylist={(playlistId, trackId) => saveTracksToPlaylist(playlistId, [trackId])} onCreatePlaylist={id => createPlaylistForTracks([id])} loadLyrics={server ? loadLyrics : undefined} onSaveLyrics={canEditTrack(currentTrack) ? (track, lyrics) => applyChanges([track], { lyrics }) : undefined} onEdit={canEditTrack(currentTrack) ? beginEditTrack : undefined}/>
            : libraryContext?.kind === 'album' && filteredTracks[0] ? <><section className="detail-banner album-detail"><div className="detail-album-art-wrap"><img className="detail-artwork" src={filteredTracks[0].cover} alt={`${libraryContext.value} album cover`}/>{filteredTracks.some(canEditTrack) && <button className="detail-image-edit" onClick={() => setEditingAlbum(filteredTracks[0])}><Pencil size={14}/> Edit artwork</button>}</div><div className="detail-copy"><span className="section-kicker">ALBUM</span><h1 title={libraryContext.value}>{libraryContext.value}</h1><button className="detail-link" onClick={() => goToArtist(filteredTracks[0])}>{filteredTracks[0].artist}</button><p>{filteredTracks.length} {filteredTracks.length === 1 ? 'song' : 'songs'}{filteredTracks[0].year ? ` · ${filteredTracks[0].year}` : ''}</p></div><div className="detail-play-actions"><button title="Shuffle" aria-label="Shuffle" className="secondary-button compact" onClick={() => player.shuffleAll(visibleTracks)}><Shuffle size={14}/> Shuffle</button><button title="Play album" aria-label="Play album" className="primary-button compact" onClick={() => player.playAll(visibleTracks)}><Play size={15} fill="currentColor"/> Play album</button></div></section><TrackTable tracks={visibleTracks} {...tableProps} onPlay={track => player.playTrack(track, visibleTracks)}/></>
            : libraryContext?.kind === 'artist' ? <><section className="detail-banner artist-detail"><div className="detail-artist-photo">{artistImages[libraryContext.value] ? <img src={artistImages[libraryContext.value].url} alt={libraryContext.value}/> : <span>{libraryContext.value.slice(0, 1).toUpperCase()}</span>}<button className="detail-image-edit" onClick={() => setEditingArtist(libraryContext.value)}><Pencil size={14}/> Edit image</button></div><div className="detail-copy"><span className="section-kicker">ARTIST</span><h1 title={libraryContext.value}>{libraryContext.value}</h1><p>{filteredTracks.length} {filteredTracks.length === 1 ? 'song' : 'songs'} in your collection</p>{artistImages[libraryContext.value]?.pageTitle && !artistImages[libraryContext.value]?.custom && <a className="artist-source" href={`https://en.wikipedia.org/wiki/${encodeURIComponent(artistImages[libraryContext.value].pageTitle!.replaceAll(' ', '_'))}`} target="_blank" rel="noreferrer">Image source: Wikipedia</a>}</div><div className="detail-play-actions"><button title="Shuffle" aria-label="Shuffle" className="secondary-button compact" onClick={() => player.shuffleAll(visibleTracks)}><Shuffle size={14}/> Shuffle</button><button title="Play artist" aria-label="Play artist" className="primary-button compact" onClick={() => player.playAll(visibleTracks)}><Play size={15} fill="currentColor"/> Play artist</button></div></section><TrackTable tracks={visibleTracks} {...tableProps} onPlay={track => player.playTrack(track, visibleTracks)}/></>
            : showsResults ? <>
              <SearchTabs tab={searchTab} counts={{ songs: results.songs.length, albums: results.albums.length, artists: results.artists.length }} onChange={setSearchTab}/>
              <div id="search-results" role="tabpanel" aria-labelledby={`search-tab-${searchTab}`}>
                {results[searchTab].length === 0 ? <div className="empty-state"><div className="empty-icon"><Music2 size={25}/></div><h3>No matching {searchTab}</h3><p>{isFiltering ? 'Try removing a filter.' : 'Check the spelling, or try fewer words.'}</p>{isFiltering && <button className="secondary-button" onClick={() => changeFilters(noFilters)}>Clear filters</button>}</div>
                : searchTab === 'albums' ? <AlbumGrid albums={results.albums} onOpen={goToAlbum}/>
                : searchTab === 'artists' ? <ArtistGrid artists={results.artists} images={artistImages} trackCounts={trackCounts} onOpen={openArtist}/>
                : <TrackTable tracks={visibleTracks} {...tableProps} onPlay={track => player.playTrack(track, visibleTracks)}/>}
              </div>
            </>
            : activeNav === 'Albums' && !isSearching ? <AlbumGrid albums={uniqueAlbums} onOpen={goToAlbum}/>
            : activeNav === 'Artists' && !isSearching ? <ArtistGrid artists={uniqueArtists} images={artistImages} trackCounts={trackCounts} onOpen={openArtist}/>
            : activeNav !== 'Now Playing' && <TrackTable tracks={visibleTracks} {...tableProps} onPlay={track => player.playTrack(track, visibleTracks)} preserveOrder={Boolean(openedPlaylist && !openedPlaylist.rules)} downloadMark={isDownloads(openedPlaylist) && downloadStatus?.on ? (id: string) => markFor(downloadStatus, id) : undefined} fixedOrder={Boolean(openedPlaylist?.rules)} onReorder={(sourceId, targetId, placeAfter) => { if (activePlaylist) reorderPlaylistTracks(activePlaylist, sourceId, targetId, placeAfter) }}/>}
            {libraryLoaded && visibleTracks.length === 0 && activeNav !== 'Now Playing' && !showsResults && <div className="empty-state"><div className="empty-icon"><Music2 size={25}/></div><h3>{isSearching ? 'No matching songs' : openedPlaylist?.rules ? 'No songs fit right now' : 'Nothing here just yet'}</h3><p>{isSearching ? isFiltering ? 'Try removing a filter.' : 'Try another search.' : openedPlaylist?.rules ? 'Songs appear here by themselves once they match the rules. Use the pencil to change them.' : isDownloads(openedPlaylist) ? 'Save songs here from their menu, or open a playlist and choose Add all to Downloads.' : server && !tracks.length ? libraryStatus?.scanning ? 'Musync is scanning your music folder. Songs will appear as they are found.' : libraryStatus?.error || 'No songs were found in your music folder.' : canImport ? 'Import some music to get started.' : 'Try another search.'}</p>{isFiltering && <button className="secondary-button" onClick={() => changeFilters(noFilters)}>Clear filters</button>}{offersImport && !isSearching && !openedPlaylist?.rules && <button className="secondary-button" onClick={openImport}><Upload size={15}/> Import music</button>}{!server && !tracks.length && <button className="secondary-button" onClick={() => void addSampleSongs()}>Try sample songs</button>}</div>}
          </>}
        </div>
      </main>

      {showQueue && <QueuePanel player={player} tracks={tracks} onRemove={removeFromQueue} onClose={() => setShowQueue(false)}/>}
      <PlayerBar player={player} isFull={activeNav === 'Now Playing'} isFavorite={favorites.includes(currentId)} playlists={manualPlaylists} showQueue={showQueue} onToggleQueue={() => setShowQueue(!showQueue)} onOpenNowPlaying={() => navigate('Now Playing')} onFavorite={toggleFavorite} onDownload={downloadTrack} onSaveToPlaylist={(playlistId, trackId) => saveTracksToPlaylist(playlistId, [trackId])} onCreatePlaylist={id => createPlaylistForTracks([id])} onGoToAlbum={goToAlbum} onGoToArtist={goToArtist} onEdit={canEditTrack(currentTrack) ? beginEditTrack : undefined} onRemove={id => requestRemoveTracks([id])} removeLabel={currentTrack?.readOnly ? 'Hide' : removeLabel}/>

      {playingMix && !notice && !stopped && <div className="app-notice" role="status"><span>Playing {playingMix.name}, {playingMix.trackIds.length} {playingMix.trackIds.length === 1 ? 'song' : 'songs'}</span><button className="notice-action" onClick={() => saveMix(playingMix)}>Save as playlist</button><button className="icon-button tiny" onClick={() => setPlayingMix(null)} aria-label="Dismiss message" title="Dismiss message"><X size={15}/></button></div>}
      {notice && <div className="app-notice" role="status"><span>{notice}</span><button className="icon-button tiny" onClick={() => setNotice('')} aria-label="Dismiss message" title="Dismiss message"><X size={15}/></button></div>}
      <Toasts toasts={toasts} onClose={closeToast}/>
      {stopped && !notice && <div className="app-notice" role="alert"><span>{stopped}</span><button className="icon-button tiny" onClick={() => setStopped('')} aria-label="Dismiss message" title="Dismiss message"><X size={15}/></button></div>}
      {newPlaylistTrackIds && <PlaylistNameModal onClose={() => setNewPlaylistTrackIds(null)} onSave={createPlaylist} onMakeSmart={newPlaylistTrackIds.length ? undefined : () => { setNewPlaylistTrackIds(null); setSmartDraft({ rules: noRules }) }}/>}
      {smartDraft && <SmartPlaylistModal name={smartDraft.name} rules={smartDraft.rules} tracks={tracks} listening={listeningFacts} onClose={() => setSmartDraft(null)} onSave={saveSmartPlaylist}/>}
      {renamingPlaylist && <PlaylistNameModal currentName={renamingPlaylist.name} onClose={() => setRenamingPlaylist(null)} onSave={name => { setPlaylists(current => current.map(playlist => playlist.id === renamingPlaylist.id ? { ...playlist, name } : playlist)); setRenamingPlaylist(null) }}/>}
      {confirmsDownloadsOff && <ConfirmModal title="Stop saving songs on this phone?" action="Turn off" onClose={() => setConfirmsDownloadsOff(false)} onConfirm={() => { downloads.setOn(false); setConfirmsDownloadsOff(false) }}><p className="modal-description">{downloadStatus?.bytes ? `This deletes the ${formatSize(downloadStatus.bytes)} of songs saved here` : 'This deletes the songs saved here'}, so they won’t play without a connection. They stay in your Downloads playlist, and turning this back on saves them again.</p></ConfirmModal>}
      {deletingPlaylist && <ConfirmModal title={`Delete “${deletingPlaylist.name}”?`} action={<><Trash2 size={15}/>Delete playlist</>} onClose={() => setDeletingPlaylist(null)} onConfirm={() => { setPlaylists(current => current.filter(playlist => playlist.id !== deletingPlaylist.id)); setDeletingPlaylist(null); if (activeNav === 'Playlist' && activePlaylist === deletingPlaylist.id) navigate(isPhoneSize() ? 'Playlists' : 'Home') }}><p className="delete-confirm-copy">{deletingPlaylist.rules ? 'Only its rules are deleted. Every song stays in your library.' : <>It has {tracksFor(deletingPlaylist.trackIds).length} {tracksFor(deletingPlaylist.trackIds).length === 1 ? 'song, which stays' : 'songs, which stay'} in your library. The playlist itself cannot be brought back.</>}</p></ConfirmModal>}
      {deleteRequestIds.length > 0 && <DeleteSongsModal tracks={tracksFor(deleteRequestIds)} choices={!server ? ['delete'] : canChangeFiles && tracksFor(deleteRequestIds).every(canEditTrack) ? ['hide', 'delete'] : ['hide']} deletesFiles={Boolean(server)} note={server && canChangeFiles && tracksFor(deleteRequestIds).some(track => track.readOnly) ? 'Songs from the shared library can only be hidden, not deleted.' : server && canEdit && !canChangeFiles ? 'Deleting files is off because Musync can only read your music folder.' : !server && nasApiBaseUrl.trim() && tracksFor(deleteRequestIds).some(track => track.source === 'nas') ? 'Files on your connected NAS are deleted too.' : undefined} onClose={() => setDeleteRequestIds([])} onConfirm={confirmRemoval}/>}
      {server && choosingFolder && <MyFolderModal user={server.user} isFirstTime={choosingFolder === 'first'} onClose={closeFolderChoice} onLinked={user => { closeFolderChoice(); userChanged(user, 'Your folder is linked. Songs appear as Musync finds them.') }}/>}
      {server && showImport && <ImportModal canUpload={canImport} startAtFolder={showImport === 'folder'} onUpload={() => { setShowImport(null); fileInputRef.current?.click() }} onClose={() => setShowImport(null)}/>}
      {showNas && <ConnectNasModal apiUrl={nasApiBaseUrl} token={nasApiToken} manifestUrl={manifestUrl} status={nasStatus} connecting={connecting} onApiUrlChange={setNasApiBaseUrl} onTokenChange={setNasApiToken} onManifestUrlChange={setManifestUrl} onClose={() => setShowNas(false)} onConnect={() => void connectNas()}/>}
      {editingAlbum && <AlbumArtworkModal track={editingAlbum} onClose={() => setEditingAlbum(null)} onSave={cover => void saveAlbumArtwork(cover)}/>}
      {editingArtist && <ArtistImageModal artist={editingArtist} currentImage={artistImages[editingArtist]?.url || ''} onClose={() => setEditingArtist(null)} onSave={url => { setArtistImage(editingArtist, url ? { url, custom: true } : null); setEditingArtist(null) }}/>}
      {editingTrack && <SongEditor track={editingTrack} onClose={() => setEditingTrack(null)} onSave={draft => void saveTrackEdits(draft)} onDownload={downloadTrack}/>}
    </div>
  )
}

export default App
