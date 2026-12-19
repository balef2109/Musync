import { describe, expect, it } from 'vitest'
import { downloadSummary, downloadsFirst, markFor, type DownloadStatus } from './downloads'

const on: DownloadStatus = { on: true, mobileData: false, offline: false, saved: ['a'], failed: [], current: 'b', bytes: 6e6, waitingForWifi: false }

describe('downloads', () => {
  it('marks each song', () => {
    expect(['a', 'b', 'c'].map(id => markFor(on, id))).toEqual(['saved', 'saving', 'waiting'])
    expect(markFor({ ...on, failed: ['c'] }, 'c')).toBe('failed')
    expect(markFor({ ...on, on: false }, 'a')).toBeNull()
  })
  it('sums up the progress', () => {
    expect(downloadSummary(on, ['a', 'b', 'c'])).toBe('Saving 2 of 3 · 6 MB')
    expect(downloadSummary({ ...on, saved: ['a', 'b'], bytes: 1.25e9 }, ['a', 'b'])).toBe('2 songs saved on this phone · 1.3 GB')
    expect(downloadSummary({ ...on, waitingForWifi: true, current: null }, ['a', 'b'])).toBe('1 of 2 songs saved · 6 MB. Waiting for Wi-Fi')
    expect(downloadSummary({ ...on, failed: ['b'], current: null }, ['a', 'b'])).toBe('1 of 2 songs saved · 6 MB. 1 could not be saved')
    expect(downloadSummary({ ...on, on: false }, ['a'])).toMatch(/^Off/)
  })
  it('lists Downloads first', () => {
    expect(downloadsFirst([{ id: 'x' }, { id: 'downloads' }]).map(item => item.id)).toEqual(['downloads', 'x'])
  })
})
