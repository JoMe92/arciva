/** How often each brightness occurs, and how much of the photo has lost its detail. */
export type PhotoTones = {
  red: Uint32Array
  green: Uint32Array
  blue: Uint32Array
  /** Parts of the photo, from 0 to 1. */
  highlights: number
  shadows: number
}

// JPEG previews move pure white and black by one step.
const WHITE = 254
const BLACK = 1
/** More pixels do not change what the curves look like. */
const COUNTED = 250_000

/** A channel at its end is enough for lost highlights, as the color is wrong then. */
const isWhite = (red: number, green: number, blue: number) =>
  red >= WHITE || green >= WHITE || blue >= WHITE
/** Strong colors often have one channel at zero without losing anything. */
const isBlack = (red: number, green: number, blue: number) =>
  red <= BLACK && green <= BLACK && blue <= BLACK

export function countTones({ data, width, height }: ImageData): PhotoTones {
  const [red, green, blue] = [0, 1, 2].map(() => new Uint32Array(256))
  const step = Math.max(1, Math.ceil((width * height) / COUNTED)) * 4
  let highlights = 0
  let shadows = 0
  let count = 0
  for (let at = 0; at < data.length; at += step) {
    // No array for each pixel: this runs for every picture while a slider moves.
    const r = data[at]
    const g = data[at + 1]
    const b = data[at + 2]
    red[r]++
    green[g]++
    blue[b]++
    if (isWhite(r, g, b)) highlights++
    else if (isBlack(r, g, b)) shadows++
    count++
  }
  return {
    red,
    green,
    blue,
    highlights: count ? highlights / count : 0,
    shadows: count ? shadows / count : 0,
  }
}

/** A whole pixel as one number, in the order of the bytes on this device. */
const pixel = (...rgba: number[]) => new Uint32Array(Uint8Array.from(rgba).buffer)[0]
const HIGHLIGHT_SHADE = pixel(230, 40, 30, 255)
const SHADOW_SHADE = pixel(40, 110, 255, 255)

/** Red where highlights are lost, blue where shadows are, transparent everywhere else. */
export function clippedParts({ data, width, height }: ImageData): ImageData {
  const shade = new ImageData(width, height)
  const pixels = new Uint32Array(shade.data.buffer)
  for (let index = 0, at = 0; index < pixels.length; index++, at += 4) {
    const r = data[at]
    const g = data[at + 1]
    const b = data[at + 2]
    if (isWhite(r, g, b)) pixels[index] = HIGHLIGHT_SHADE
    else if (isBlack(r, g, b)) pixels[index] = SHADOW_SHADE
  }
  return shade
}

const COLUMNS = 64

/** The outline of a channel in a box of 256 x 100, for an SVG path. */
export function tonePath(channel: Uint32Array, highest: number): string {
  const values = columns(channel)
  const points = values.map((value, index) => {
    const x = (index / (COLUMNS - 1)) * 256
    return `L${x.toFixed(1)} ${(100 - Math.min(1, value / highest) * 100).toFixed(1)}`
  })
  return `M0 100${points.join('')}L256 100Z`
}

function columns(channel: Uint32Array): number[] {
  const width = 256 / COLUMNS
  return Array.from({ length: COLUMNS }, (_, index) =>
    channel.subarray(index * width, (index + 1) * width).reduce((sum, value) => sum + value, 0)
  )
}

/** The same height for all channels. Both ends are left out: a black frame or a white sky
 *  would make everything else flat. */
export function highestTone({ red, green, blue }: PhotoTones): number {
  return Math.max(1, ...[red, green, blue].flatMap((channel) => columns(channel).slice(1, -1)))
}
