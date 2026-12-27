import { thumbHashToDataURL } from 'thumbhash'

/** Tiles come and go while somebody scrolls, and making one takes about a millisecond. */
const made = new Map<string, string | null>()
const MOST = 2_000

/** The tiny blurred picture of a photo as an address, or null if there is none. */
export function thumbHashSrc(placeholder: string | null | undefined): string | null {
  if (!placeholder) return null
  const known = made.get(placeholder)
  if (known !== undefined) return known
  let src: string | null = null
  try {
    src = thumbHashToDataURL(Uint8Array.from(atob(placeholder), (char) => char.charCodeAt(0)))
  } catch {
    // Not from this server version. A gray tile is fine.
  }
  if (made.size >= MOST) made.delete(made.keys().next().value!)
  made.set(placeholder, src)
  return src
}
