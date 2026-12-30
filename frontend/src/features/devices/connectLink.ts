/** Address and code in one text, for the program on the other computer. */
export const connectLink = (address: string, code: string) => `${address}/devices#connect=${code}`

/** Takes a link apart that was pasted instead of an address. */
export function readConnectLink(text: string): { server: string; code: string } | null {
  try {
    const url = new URL(text.trim())
    const code = new URLSearchParams(url.hash.slice(1)).get('connect')
    return code ? { server: url.origin, code } : null
  } catch {
    return null
  }
}

/** App pages and loopback addresses cannot be opened from another device. */
export const isOnlyHere = (address: string) =>
  !/^https?:\/\//.test(address) ||
  /^(localhost|127\.[\d.]+|0\.0\.0\.0|\[::1?\])$/.test(new URL(address).hostname)
