import type { KeyboardEvent } from 'react'

export type SearchTab = 'songs' | 'albums' | 'artists'
const tabs: { id: SearchTab; name: string }[] = [{ id: 'songs', name: 'Songs' }, { id: 'albums', name: 'Albums' }, { id: 'artists', name: 'Artists' }]

export function SearchTabs({ tab, counts, onChange }: { tab: SearchTab; counts: Record<SearchTab, number>; onChange: (tab: SearchTab) => void }) {
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    const next = (tabs.findIndex(({ id }) => id === tab) + step + tabs.length) % tabs.length
    onChange(tabs[next].id)
    event.currentTarget.querySelectorAll('button')[next].focus()
  }
  return <div className="search-tabs" role="tablist" aria-label="Search results" onKeyDown={onKeyDown}>
    {tabs.map(({ id, name }) => <button type="button" key={id} role="tab" id={`search-tab-${id}`} aria-selected={tab === id} aria-controls="search-results" tabIndex={tab === id ? 0 : -1} onClick={() => onChange(id)}>{name} <span>{counts[id].toLocaleString()}</span></button>)}
  </div>
}
