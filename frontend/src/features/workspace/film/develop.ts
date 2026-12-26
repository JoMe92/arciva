import type { FilmKind, FilmState } from './types'

/**
 * Turns the pixels of a scan into a photo for the preview. The server does the same with
 * all bits of the original, see `native/src/film.rs`, which also explains the formulas.
 * `native/tests/film.json` holds examples that both have to agree on.
 */

const WEIGHTS = [0.2126, 0.7152, 0.0722]
const DARKEST = 1 / 512
const END_RANGE = 0.2
const PAPER_STEPS = 4095

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/** Where a value of the scan lies between black (0) and white (1). */
function position(kind: FilmKind, value: number, black: number, white: number): number {
  if (kind === 'slide') return (value - black) / Math.max(white - black, 0.02)
  const base = Math.max(black, 2 * DARKEST)
  const range = Math.max(Math.log(base / Math.max(white, DARKEST)), 0.05)
  return Math.log(base / Math.max(value, DARKEST)) / range
}

function exponents(film: FilmState): number[] {
  const all = 4 ** -film.brightness
  if (film.kind === 'bw') return [all, all, all]
  return [
    all * 2 ** (-0.5 * film.temperature),
    all * 2 ** (0.5 * film.tint),
    all * 2 ** (0.5 * film.temperature),
  ]
}

function toneTable(film: FilmState, channel: number): Float32Array {
  const exponent = exponents(film)[channel]
  const wanted = Math.min(1, Math.max(-1, film.contrast + (film.paper?.contrast ?? 0)))
  const contrast = wanted < 0 ? wanted / 2 : wanted
  const start = -END_RANGE * film.blacks
  const end = 1 - END_RANGE * film.whites
  return Float32Array.from({ length: 256 }, (_, value) => {
    const place = position(film.kind, value / 255, film.black[channel], film.white[channel])
    const tone = clamp((place - start) / (end - start)) ** exponent
    return tone + contrast * (tone * tone * (3 - 2 * tone) - tone)
  })
}

/** What the paper makes of a tone, which is one of the steps up to `PAPER_STEPS`. */
function printer(film: FilmState, channel: number): (step: number) => number {
  const low = film.paper?.low[channel] ?? 0
  const high = film.paper?.high[channel] ?? 1
  const curve = film.paper?.curve[channel] ?? 1
  return (step) => Math.round((low + (high - low) * (step / PAPER_STEPS) ** curve) * 255)
}

/** For all steps, and for `below` and `above` more that lie beyond black and white. */
function printTable(film: FilmState, channel: number, below = 0, above = 0) {
  const print = printer(film, channel)
  const table = new Uint8ClampedArray(below + PAPER_STEPS + 1 + above)
  for (let step = 0; step <= PAPER_STEPS; step++) table[below + step] = print(step)
  table.fill(table[below], 0, below)
  table.fill(table[below + PAPER_STEPS], below + PAPER_STEPS + 1)
  return table
}

/** From the value of the scan to that of the photo, if the colors do not depend on each other. */
const directTable = (film: FilmState, channel: number) => {
  const print = printer(film, channel)
  return Uint8ClampedArray.from(toneTable(film, channel), (tone) => print(stepOf(tone)))
}

const stepOf = (tone: number) => (clamp(tone) * PAPER_STEPS + 0.5) | 0

type Scan = Uint8Array | Uint8ClampedArray

/** The usual colors: each one only depends on itself. */
function developDirectly(scan: Scan, film: FilmState, photo: Uint8Array) {
  const [red, green, blue] = [0, 1, 2].map((channel) => directTable(film, channel))
  for (let at = 0; at < scan.length; at += 4) {
    photo[at] = red[scan[at]]
    photo[at + 1] = green[scan[at + 1]]
    photo[at + 2] = blue[scan[at + 2]]
    photo[at + 3] = scan[at + 3]
  }
}

function developGray(scan: Scan, film: FilmState, photo: Uint8Array) {
  const [red, green, blue] = [0, 1, 2].map((channel) => toneTable(film, channel))
  const [printRed, printGreen, printBlue] = [0, 1, 2].map((channel) => printTable(film, channel))
  const [redWeight, greenWeight, blueWeight] = WEIGHTS
  for (let at = 0; at < scan.length; at += 4) {
    const step = stepOf(
      red[scan[at]] * redWeight +
        green[scan[at + 1]] * greenWeight +
        blue[scan[at + 2]] * blueWeight
    )
    photo[at] = printRed[step]
    photo[at + 1] = printGreen[step]
    photo[at + 2] = printBlue[step]
    photo[at + 3] = scan[at + 3]
  }
}

/**
 * Each color becomes `gray + (color - gray) * saturation`. All that depends on one value of
 * the scan is in tables, and so are the colors beyond black and white, which would have to be
 * limited for each pixel.
 */
function developColors(scan: Scan, film: FilmState, saturation: number, photo: Uint8Array) {
  const beyond = Math.ceil(Math.max(0, saturation - 1) * PAPER_STEPS) + 1
  const [printRed, printGreen, printBlue] = [0, 1, 2].map((channel) =>
    printTable(film, channel, beyond, beyond)
  )
  const tones = [0, 1, 2].map((channel) => toneTable(film, channel))
  const [red, green, blue] = tones.map((table) =>
    Float64Array.from(table, (tone) => tone * saturation * PAPER_STEPS)
  )
  const [grayOfRed, grayOfGreen, grayOfBlue] = tones.map((table, channel) =>
    Float64Array.from(table, (tone) => tone * WEIGHTS[channel] * (1 - saturation) * PAPER_STEPS)
  )
  const start = beyond + 0.5
  for (let at = 0; at < scan.length; at += 4) {
    const r = scan[at]
    const g = scan[at + 1]
    const b = scan[at + 2]
    const gray = start + grayOfRed[r] + grayOfGreen[g] + grayOfBlue[b]
    photo[at] = printRed[(gray + red[r]) | 0]
    photo[at + 1] = printGreen[(gray + green[g]) | 0]
    photo[at + 2] = printBlue[(gray + blue[b]) | 0]
    photo[at + 3] = scan[at + 3]
  }
}

/**
 * `scan` has RGBA pixels. The result is a new array.
 *
 * This runs for each frame while a slider moves, so films without color and those with their
 * usual colors skip what they do not need.
 */
export function developFilm(scan: Scan, film: FilmState): Uint8Array<ArrayBuffer> {
  const saturation =
    film.kind === 'bw' ? 0 : Math.max(0, film.saturation * (film.paper?.saturation ?? 1))
  const photo = new Uint8Array(scan.length)
  if (saturation === 1) developDirectly(scan, film, photo)
  else if (saturation === 0) developGray(scan, film, photo)
  else developColors(scan, film, saturation, photo)
  return photo
}

/**
 * Whether the values of the file matter as they are. The browser would otherwise adapt them
 * to the screen with the color profile of the scanner, which means nothing for a negative.
 */
export const needsPlainValues = (film: FilmState | null | undefined) =>
  Boolean(film && film.kind !== 'slide')
