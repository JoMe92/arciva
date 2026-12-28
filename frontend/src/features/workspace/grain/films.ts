import { t } from '../../../shared/i18n'
import type { QuickFixGrainState } from '../edits/detail'

export type FilmGroup = 'blackWhite' | 'negative' | 'slide' | 'cine'

export type GrainFilm = {
  /** As the renderer and the server know it. */
  id: string
  group: FilmGroup
  name: string
  /** The share of independent colors if nobody chose one. */
  color: number
  /**
   * The amount for a photo that had none. Fine grain needs more of it: at the same amount, it
   * could not be seen. In each group, the films differ enough to be told apart.
   */
  amount: number
  /** Super 8 and Super 16 are formats themselves. */
  formats: boolean
  /** For names that do not explain themselves. */
  note?: string
}

const film = (
  group: FilmGroup,
  id: string,
  name: string,
  color: number,
  amount: number,
  formats = true,
  note?: string
): GrainFilm => ({ id, group, name, color, amount, formats, note })

const PUSHED = t('Exposed in little light and developed for longer, which makes the grain coarse.')

/**
 * The only place with the names of the films. They say what kind of film it is and name no
 * product, because none of them was measured. The rest is that of `GRAIN_PROFILES` in the
 * renderer, which a test compares.
 */
export const GRAIN_FILMS: GrainFilm[] = [
  film('blackWhite', 'bw-fine-50', t('Fine 50'), 0, 0.5),
  film('blackWhite', 'bw-classic-400', t('Classic 400'), 0, 0.4),
  film('blackWhite', 'bw-modern-100', t('Modern 100'), 0, 0.65),
  film('blackWhite', 'bw-modern-400', t('Modern 400'), 0, 0.5),
  film('blackWhite', 'bw-pushed-1600', t('Pushed 1600'), 0, 0.4, true, PUSHED),
  film('blackWhite', 'bw-pushed-3200', t('Pushed 3200'), 0, 0.4, true, PUSHED),
  film('negative', 'neg-portrait-160', t('Portrait 160'), 0.2, 0.5),
  film('negative', 'neg-portrait-400', t('Portrait 400'), 0.2, 0.5),
  film('negative', 'neg-everyday-200', t('Everyday 200'), 0.2, 0.55),
  film('negative', 'neg-lowlight-800', t('Low light 800'), 0.25, 0.5),
  film('slide', 'slide-50', t('Slide 50'), 0.15, 0.6),
  film('slide', 'slide-100', t('Slide 100'), 0.15, 0.8),
  film('cine', 'cine-50d', t('Daylight 50'), 0.2, 0.5),
  film('cine', 'cine-250d', t('Daylight 250'), 0.2, 0.5),
  film(
    'cine',
    'cine-500t',
    t('Tungsten 500'),
    0.2,
    0.45,
    true,
    t('Film for the warm light of lamps. Here only its grain counts, not its colors.')
  ),
  film('cine', 'cine-super16', 'Super 16', 0.15, 0.4, false),
  film('cine', 'cine-super8', 'Super 8', 0.15, 0.4, false),
]

export const FILM_GROUPS: { value: FilmGroup; label: string }[] = [
  { value: 'blackWhite', label: t('Black & White') },
  { value: 'negative', label: t('Color negative') },
  { value: 'slide', label: t('Slide', undefined, 'film') },
  { value: 'cine', label: t('Cinema') },
]

export const SIMPLE_SIZES: { value: QuickFixGrainState['size']; label: string }[] = [
  { value: 'fine', label: t('Fine') },
  { value: 'medium', label: t('Medium') },
  { value: 'coarse', label: t('Coarse') },
]

export const filmOf = (grain: Pick<QuickFixGrainState, 'profile'>) =>
  GRAIN_FILMS.find(({ id }) => id === grain.profile)

/** What a grain is called, also the simple one. */
export const grainName = (grain: Pick<QuickFixGrainState, 'profile' | 'size'>) =>
  filmOf(grain)?.name ?? SIMPLE_SIZES.find(({ value }) => value === grain.size)?.label ?? ''
