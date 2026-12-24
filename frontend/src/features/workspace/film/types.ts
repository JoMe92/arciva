/** Values for red, green and blue. */
export type Rgb = [number, number, number]

/** What is on a scan: a color negative, a black and white one, or a positive. */
export type FilmKind = 'color' | 'bw' | 'slide'

/** How a development profile prints the tones. */
export type FilmPaper = {
  contrast: number
  saturation: number
  /** Exponents for the tones. */
  curve: Rgb
  /** The color of black and of white. */
  low: Rgb
  high: Rgb
}

/** Develops a scan of film, before all other edits. */
export type FilmState = {
  kind: FilmKind
  /**
   * Values of the scan, from 0 to 1, that become black and white. In a negative, black is
   * the bright film base.
   */
  black: Rgb
  white: Rgb
  brightness: number
  contrast: number
  blacks: number
  whites: number
  temperature: number
  tint: number
  /** 1 leaves the colors as they are. */
  saturation: number
  /** Which profile was chosen. Its values are in `paper`, so later changes do no harm. */
  profile: string | null
  paper: FilmPaper | null
}
