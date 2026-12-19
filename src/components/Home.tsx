import type { ReactNode } from 'react'
import { Pause, Play, Shuffle } from 'lucide-react'
import type { Player } from '../hooks/usePlayback'
import { homeCategories, type HomeCategory } from '../lib/memories'
import { moodOptions, type MoodKey } from '../lib/moods'
import type { Track } from '../types'
import { useDismiss } from '../hooks/useDismiss'
import { SongMenu, type SongMenuProps } from './SongMenu'

type HomeProps = {
  /** Songs that can't play right now. They are shown faded. */
  isUnavailable: (id: string) => boolean
  tracks: Track[]
  player: Player
  recentTracks: Track[]
  mostPlayedTracks: Track[]
  category: HomeCategory
  categoryTracks: Track[]
  /** The season behind this month's old favorites, such as "Summer 2025". */
  season?: string
  moodMixes: Record<MoodKey, { tracks: Track[]; matchCount: number }>
  /** Songs whose sound is still being measured, which may yet suit a mood. */
  measuring: number
  onSelectCategory: (category: HomeCategory) => void
  onPlayMood: (mood: MoodKey) => void
  onGoToAlbum: (track: Track) => void
  onGoToArtist: (track: Track) => void
  onShowLastAdded: () => void
  songMenu: SongMenuProps
  favorites: string[]
  onFavorite: (id: string) => void
}

const SHELF_SIZE = 6
const songCount = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'song' : 'songs'}`
/** One song for each cover, so a whole album does not fill a row. */
const onePerCover = (tracks: Track[]) => {
  const covers = new Set<string>()
  return tracks.filter(track => { const key = `${track.cover}|${track.album}`; return !covers.has(key) && covers.add(key) })
}

function Shelf({ title, action, songs, context, player, empty, isUnavailable }: { title: string; action?: ReactNode; songs: Track[]; context: Track[]; player: Player; empty?: string; isUnavailable: (id: string) => boolean }) {
  return <section className="home-section">
    <div className="home-heading"><h2>{title}</h2>{action}</div>
    {songs.length ? <div className="home-shelf">{songs.slice(0, SHELF_SIZE).map(track => {
      const playing = player.isPlaying && player.currentId === track.id
      return <button key={track.id} className={`album-card ${isUnavailable(track.id) ? 'is-unavailable' : ''}`} onClick={() => player.playTrack(track, context)} aria-label={`${playing ? 'Pause' : 'Play'} ${track.title} by ${track.artist}`}><div className="cover-wrap"><img src={track.cover} alt="" loading="lazy"/><span className="cover-play">{playing ? <Pause size={18} fill="currentColor"/> : <Play size={18} fill="currentColor"/>}</span></div><strong title={track.title}>{track.title}</strong><span>{track.artist}</span></button>
    })}</div> : <p className="home-category-empty">{empty}</p>}
  </section>
}

/** Where listening left off, then moods and rows of songs to start from. */
export function Home({ tracks, player, isUnavailable, recentTracks, mostPlayedTracks, category, categoryTracks, season, moodMixes, measuring, onSelectCategory, onPlayMood, onGoToAlbum, onGoToArtist, onShowLastAdded, songMenu, favorites, onFavorite }: HomeProps) {
  const openMenu = songMenu.menuTrack ?? songMenu.playlistTarget
  useDismiss(openMenu !== null, '.menu-open .more-wrap', byEscape => {
    if (byEscape) document.querySelector<HTMLElement>('.menu-open .more-wrap>button')?.focus()
    songMenu.onMenu(null); songMenu.onAddToPlaylist(null)
  })
  const { currentTrack: featured, isPlaying } = player
  if (!featured) return null
  const lastAdded = [...tracks].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
  const heardBefore = recentTracks.some(track => track.id === featured.id)
  // Until there is enough history, the newest songs fill the remaining places.
  const quick = [...new Set([...recentTracks, ...lastAdded])].filter(track => track.id !== featured.id).slice(0, 8)
  const moods = moodOptions.filter(mood => moodMixes[mood.id].tracks.length)

  return <div className="home">
    <h1 className="sr-only">Home</h1>
    <div className="home-top">
      <section className="home-featured" aria-label={isPlaying ? 'Now playing' : 'Continue listening'}>
        <img src={featured.cover} alt={`${featured.album} album artwork`}/>
        <div className="home-featured-details">
          <span>{isPlaying ? 'Now playing' : heardBefore ? 'Continue listening' : 'Start listening'}</span>
          <h2 title={featured.title}>{featured.title}</h2>
          <p><button onClick={() => onGoToArtist(featured)}>{featured.artist}</button><button onClick={() => onGoToAlbum(featured)}>{featured.album}</button></p>
          <div className="home-featured-actions"><button className="primary-button" onClick={player.toggle}>{isPlaying ? <Pause size={16} fill="currentColor"/> : <Play size={16} fill="currentColor"/>} {isPlaying ? 'Pause' : 'Play'}</button><button className="secondary-button" onClick={() => player.shuffleAll(tracks)}><Shuffle size={15}/> Shuffle all</button></div>
        </div>
      </section>
      {quick.length > 0 && <section className="home-quick" aria-label="Recent songs">{quick.map(track => <div key={track.id} className={`home-quick-item ${openMenu === track.id ? 'menu-open' : ''} ${isUnavailable(track.id) ? 'is-unavailable' : ''}`}><button className="home-quick-play" onClick={() => player.playTrack(track, quick)} aria-label={`Play ${track.title} by ${track.artist}`}><span className="home-quick-cover"><img src={track.cover} alt=""/><Play size={17} fill="currentColor"/></span><span className="home-quick-text"><strong title={track.title}>{track.title}</strong><small>{track.artist}</small></span></button><SongMenu track={track} {...songMenu} verticalDots isFavorite={favorites.includes(track.id)} onFavorite={onFavorite}/></div>)}</section>}
    </div>

    {(moods.length > 0 || measuring > 0) && <section className="home-section">
      <div className="home-heading"><h2>Play a mood</h2>{measuring > 0 && <span className="mood-progress">Still listening to {songCount(measuring)}</span>}</div>
      <div className="home-moods">{moods.map(mood => {
        const covers = onePerCover(moodMixes[mood.id].tracks)
        return <button key={mood.id} onClick={() => onPlayMood(mood.id)} title={mood.description} aria-label={`Play ${mood.name} mix, ${songCount(moodMixes[mood.id].matchCount)}`}><span className={`home-mood-art ${covers.length < 4 ? 'single' : ''}`}>{covers.slice(0, covers.length < 4 ? 1 : 4).map(track => <img key={track.id} src={track.cover} alt="" loading="lazy"/>)}<span className="cover-play"><Play size={18} fill="currentColor"/></span></span><strong>{mood.name}</strong><small>{songCount(moodMixes[mood.id].matchCount)}</small></button>
      })}</div>
    </section>}

    <Shelf isUnavailable={isUnavailable} title="Recently added" songs={onePerCover(lastAdded)} context={lastAdded} player={player} action={<button className="text-button" onClick={onShowLastAdded}>Show all</button>}/>
    {mostPlayedTracks.length > 0 && <Shelf isUnavailable={isUnavailable} title="Most played" songs={mostPlayedTracks} context={mostPlayedTracks} player={player}/>}
    <Shelf isUnavailable={isUnavailable} title={category === 'Old favorites' && season ? `Old favorites from ${season}` : category} songs={categoryTracks} context={categoryTracks} player={player}
      empty={category === 'Most skipped' ? 'Songs you skip while playing will show here.' : 'Each month, your top songs from a past season show here. Seasons must be at least two months old.'}
      action={<span className="home-category-select-wrap"><select className="home-category-select" aria-label="Choose what this row shows" value={category} onChange={event => onSelectCategory(event.target.value as HomeCategory)}>{homeCategories.map(option => <option key={option}>{option}</option>)}</select></span>}/>
  </div>
}
