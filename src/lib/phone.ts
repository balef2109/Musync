const CODE = /^#connect=([\w-]{43})$/

/** The code goes after the #, which browsers keep to themselves, so it never reaches a server log. */
export const connectLink = (address: string, code: string) => `${address}/#connect=${code}`
export const codeFromHash = (hash: string) => CODE.exec(hash)?.[1] ?? null

/** The phone app shows Musync in its own window. Its server screen opens from this link. */
export const isPhoneApp = /\bMusyncApp\//.test(globalThis.navigator?.userAgent ?? '')
export const PHONE_APP_SERVER = 'musync-app://server'

/** The same width as the phone layout in index.css. */
export const isPhoneSize = () => window.matchMedia('(max-width: 760px)').matches

/** localhost means the phone itself when a phone opens it. */
export const isOnlyThisComputer = (origin: string) => /^(localhost|.+\.localhost|127\..+|\[::1\])$/.test(new URL(origin).hostname)

export function readAddress(input: string): { origin: string } | { problem: string } {
  const text = input.trim()
  if (!text) return { problem: 'Enter the address your phone uses for Musync.' }
  let url: URL
  try { url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `http://${text}`) } catch { return { problem: 'That address is not right. It should look like http://192.168.1.20:3737.' } }
  if (!/^https?:$/.test(url.protocol)) return { problem: 'The address should start with http:// or https://.' }
  if (isOnlyThisComputer(url.origin)) return { problem: 'That address only works on this computer. Use the address of your NAS instead.' }
  return { origin: url.origin }
}
