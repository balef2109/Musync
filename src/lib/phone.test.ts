import { describe, expect, it } from 'vitest'
import { codeFromHash, connectLink, readAddress } from './phone'

describe('connecting a phone', () => {
  it('puts the code after the # and reads it back', () => {
    const code = 'a_-'.repeat(14) + 'b'
    const link = new URL(connectLink('http://10.0.0.5:3737', code))
    expect(link.pathname + link.search).toBe('/')
    expect(codeFromHash(link.hash)).toBe(code)
    expect(codeFromHash('#connect=short')).toBeNull()
    expect(codeFromHash('')).toBeNull()
  })
  it('tidies addresses and refuses ones a phone cannot open', () => {
    expect(readAddress(' 10.0.0.5:3737/songs ')).toEqual({ origin: 'http://10.0.0.5:3737' })
    expect(readAddress('nas:3737')).toEqual({ origin: 'http://nas:3737' })
    expect(readAddress('https://nas.example.ts.net/')).toEqual({ origin: 'https://nas.example.ts.net' })
    for (const address of ['', 'http://', 'ftp://nas', 'http://localhost:3737', '127.0.0.1:3737']) expect(readAddress(address), address).toHaveProperty('problem')
  })
})
