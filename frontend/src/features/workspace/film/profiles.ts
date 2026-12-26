import type { FilmStart } from '../../../shared/api/assets'
import type { FilmKind, FilmPaper, FilmState, Rgb } from './types'
import { t } from '../../../shared/i18n'

export type FilmProfile = {
  id: string
  name: string
  description: string
  kinds: FilmKind[]
  paper: FilmPaper
}

const NEUTRAL: FilmPaper = {
  contrast: 0,
  saturation: 1,
  curve: [1, 1, 1],
  low: [0, 0, 0],
  high: [1, 1, 1],
}

const profile = (
  id: string,
  name: string,
  description: string,
  kinds: FilmKind[],
  paper: Partial<FilmPaper>
): FilmProfile => ({ id, name, description, kinds, paper: { ...NEUTRAL, ...paper } })

const COLOR: FilmKind[] = ['color', 'slide']
const BW: FilmKind[] = ['bw']

/**
 * Our own approximations of what films and papers are known for, not measurements of them.
 * The values are saved with each photo, so a change here only affects later ones.
 */
export const FILM_PROFILES: FilmProfile[] = [
  profile(
    'flat',
    t('Flat'),
    t('All tones, little contrast. A start for own edits'),
    ['color', 'bw', 'slide'],
    {}
  ),
  profile('lab', t('Lab print'), t('Clear contrast and clean colors, as from a photo lab'), COLOR, {
    contrast: 0.3,
    saturation: 1.1,
    curve: [0.98, 1, 1.02],
  }),
  profile(
    'portrait',
    t('Portrait', undefined, 'photo of a person'),
    t('Soft, with calm colors and warm skin'),
    COLOR,
    {
      contrast: 0.2,
      saturation: 0.95,
      curve: [0.94, 1, 1.03],
      low: [0.025, 0.022, 0.025],
      high: [1, 0.992, 0.97],
    }
  ),
  profile('vivid', t('Vivid'), t('Strong colors and deep blacks, for landscapes'), COLOR, {
    contrast: 0.6,
    saturation: 1.35,
  }),
  profile('golden', t('Golden'), t('Warm and yellow, like holiday photos of the nineties'), COLOR, {
    contrast: 0.35,
    saturation: 1.12,
    curve: [0.9, 0.99, 1.12],
    high: [1, 0.985, 0.93],
  }),
  profile('green', t('Cool green'), t('Cool shadows and fresh greens'), COLOR, {
    contrast: 0.35,
    saturation: 1.06,
    curve: [1.05, 0.96, 0.99],
    low: [0.008, 0.024, 0.024],
  }),
  profile('cinema', t('Cinema'), t('Muted, blue shadows and warm light, like a film copy'), COLOR, {
    contrast: 0.3,
    saturation: 0.86,
    curve: [1, 0.99, 0.98],
    low: [0.015, 0.03, 0.045],
    high: [1, 0.985, 0.94],
  }),
  profile('faded', t('Faded print'), t('Pale, with gray blacks, like an old print'), COLOR, {
    saturation: 0.78,
    curve: [0.94, 1, 1],
    low: [0.1, 0.085, 0.1],
    high: [0.97, 0.95, 0.89],
  }),
  profile('bw-normal', t('Normal paper'), t('Balanced contrast, neutral tone'), BW, {
    contrast: 0.35,
  }),
  profile('bw-hard', t('Hard paper'), t('High contrast, for thin negatives'), BW, {
    contrast: 0.9,
  }),
  profile('bw-warm', t('Warm paper'), t('Cream whites and brown blacks'), BW, {
    contrast: 0.3,
    curve: [0.94, 1, 1.08],
    low: [0.035, 0.027, 0.02],
    high: [1, 0.985, 0.945],
  }),
  profile('bw-selenium', t('Selenium'), t('Deep blacks with a touch of violet'), BW, {
    contrast: 0.5,
    curve: [0.99, 1.03, 0.97],
    low: [0.014, 0.006, 0.02],
  }),
  profile('bw-sepia', t('Sepia'), t('Brown tones of an old print'), BW, {
    contrast: 0.25,
    curve: [0.78, 1, 1.3],
    low: [0.06, 0.035, 0.015],
    high: [1, 0.97, 0.88],
  }),
  profile('bw-blue', t('Cyanotype'), t('Prussian blue on white paper'), BW, {
    contrast: 0.3,
    curve: [1.6, 1.05, 0.7],
    low: [0, 0.06, 0.16],
    high: [0.97, 0.99, 1],
  }),
]

/** What a photo gets when it is developed for the first time. */
const FIRST_PROFILE: Record<FilmKind, string> = { color: 'lab', bw: 'bw-normal', slide: 'flat' }

export const profilesFor = (kind: FilmKind) =>
  FILM_PROFILES.filter(({ kinds }) => kinds.includes(kind))

/** The film with another profile. The sliders stay. */
export function withProfile(film: FilmState, id: string): FilmState {
  const chosen = profilesFor(film.kind).find((entry) => entry.id === id)
  return chosen ? { ...film, profile: id, paper: chosen.paper } : film
}

/**
 * A scan with the values the server found. What was chosen before stays, as long as it suits
 * the kind of film.
 */
export function startFilm(found: FilmStart, before: FilmState | null): FilmState {
  const film: FilmState = {
    kind: found.kind,
    black: [...found.black],
    white: [...found.white],
    brightness: found.brightness,
    temperature: found.temperature,
    tint: found.tint,
    contrast: before?.contrast ?? 0,
    blacks: before?.blacks ?? 0,
    whites: before?.whites ?? 0,
    saturation: before?.saturation ?? 1,
    profile: null,
    paper: null,
  }
  const kept = before?.profile && profilesFor(found.kind).some(({ id }) => id === before.profile)
  return withProfile(film, kept ? before.profile! : FIRST_PROFILE[found.kind])
}

/** `black` or `white` from a place in the scan, which becomes neutral. */
export const withEnd = (film: FilmState, end: 'black' | 'white', value: Rgb): FilmState => ({
  ...film,
  [end]: value,
})
