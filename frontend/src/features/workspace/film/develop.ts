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

function printTable(film: FilmState, channel: number): Uint8ClampedArray {
  const low = film.paper?.low[channel] ?? 0
  const high = film.paper?.high[channel] ?? 1
  const curve = film.paper?.curve[channel] ?? 1
  return Uint8ClampedArray.from({ length: PAPER_STEPS + 1 }, (_, step) =>
    Math.round((low + (high - low) * (step / PAPER_STEPS) ** curve) * 255)
  )
}

/** `scan` has RGBA pixels. The result is a new array. */
export function developFilm(
  scan: Uint8Array | Uint8ClampedArray,
  film: FilmState
): Uint8Array<ArrayBuffer> {
  const [red, green, blue] = [0, 1, 2].map((channel) => toneTable(film, channel))
  const [printRed, printGreen, printBlue] = [0, 1, 2].map((channel) => printTable(film, channel))
  const saturation = film.kind === 'bw' ? 0 : film.saturation * (film.paper?.saturation ?? 1)
  const photo = new Uint8Array(scan.length)
  for (let at = 0; at < scan.length; at += 4) {
    const r = red[scan[at]]
    const g = green[scan[at + 1]]
    const b = blue[scan[at + 2]]
    const gray = r * WEIGHTS[0] + g * WEIGHTS[1] + b * WEIGHTS[2]
    photo[at] = printRed[(clamp(gray + (r - gray) * saturation) * PAPER_STEPS + 0.5) | 0]
    photo[at + 1] = printGreen[(clamp(gray + (g - gray) * saturation) * PAPER_STEPS + 0.5) | 0]
    photo[at + 2] = printBlue[(clamp(gray + (b - gray) * saturation) * PAPER_STEPS + 0.5) | 0]
    photo[at + 3] = scan[at + 3]
  }
  return photo
}

/**
 * Whether the values of the file matter as they are. The browser would otherwise adapt them
 * to the screen with the color profile of the scanner, which means nothing for a negative.
 */
export const needsPlainValues = (film: FilmState | null | undefined) =>
  Boolean(film && film.kind !== 'slide')
