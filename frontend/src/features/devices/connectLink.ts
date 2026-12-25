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

/** Whether only this computer knows the server by this address. */
export const isOnlyHere = (address: string) =>
  /^(localhost|127\.|\[::1\])/.test(new URL(address).host)
