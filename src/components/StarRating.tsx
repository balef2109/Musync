import { useState } from 'react'
import { Star } from 'lucide-react'
import { ratingOf } from '../lib/library'
import type { Track } from '../types'

/** Five stars to click, which fill up to the one being pointed at. Clicking the current rating clears it. */
export function StarRating({ track, onRate, size = 14 }: { track: Track; onRate: (id: string, rating: number) => void; size?: number }) {
  const [hovered, setHovered] = useState(0)
  const rating = ratingOf(track)
  const lit = hovered || rating
  return <span className="star-rating" role="group" aria-label={rating ? `Rated ${rating} of 5` : 'Not rated'} onMouseLeave={() => setHovered(0)}>{[1, 2, 3, 4, 5].map(stars => <button type="button" key={stars} className={stars <= lit ? 'filled' : ''} onMouseEnter={() => setHovered(stars)} onClick={event => { event.stopPropagation(); setHovered(0); onRate(track.id, stars === rating ? 0 : stars) }} aria-label={stars === rating ? `Clear rating for ${track.title}` : `Rate ${track.title} ${stars} ${stars === 1 ? 'star' : 'stars'}`} title={stars === rating ? `Clear rating for ${track.title}` : `Rate ${track.title} ${stars} ${stars === 1 ? 'star' : 'stars'}`}><Star size={size} fill={stars <= lit ? 'currentColor' : 'none'}/></button>)}</span>
}
