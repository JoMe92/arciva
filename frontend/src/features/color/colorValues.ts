import type {
  CalibrationDocument,
  ChartEdition,
  ChartWarning,
  ColorChart,
  ColorProfile,
  Triple,
} from '../../shared/api/colorProfiles'
import type { CalibrationValues, LookNumbers, OwnProfile } from '../../shared/api/profiles'

export const PROFILES_KEY = ['color-profiles']
export const TABLES_KEY = ['lookup-tables']

export const PATCH_NAMES = [
  ...['dark skin', 'light skin', 'blue sky', 'foliage', 'blue flower', 'bluish green'],
  ...['orange', 'purplish blue', 'moderate red', 'purple', 'yellow green', 'orange yellow'],
  ...['blue', 'green', 'red', 'yellow', 'magenta', 'cyan'],
  ...['white', 'light gray', 'gray', 'dark gray', 'darker gray', 'black'],
]

export const cssColor = (color: Triple) =>
  `rgb(${color.map((value) => Math.round(255 * Math.min(1, Math.max(0, value)))).join(' ')})`

/** Five digits are more than can be seen, and keep the edits and addresses short. */
const short = (value: number) => Number(value.toFixed(5))
// The server leaves out what is empty in edits, but not in profiles.
const shortened = <T>(value: T): T =>
  JSON.parse(
    JSON.stringify(value, (_, part) =>
      part === null ? undefined : typeof part === 'number' ? short(part) : part
    )
  )

/** The profile of a film as part of the edits of a photo. */
export const filmForEdits = ({ id, name }: ColorProfile, look: LookNumbers): OwnProfile => ({
  id,
  name,
  look: shortened(look),
})

/** A calibration as part of the edits of a photo. */
export const calibrationForEdits = ({
  id,
  name,
  calibration,
}: Pick<ColorProfile, 'id' | 'name' | 'calibration'>): CalibrationValues => ({
  id,
  name,
  lights: (calibration?.lights ?? []).map(({ kelvin, matrix }) =>
    shortened({ kelvin: Math.round(kelvin), matrix })
  ),
})

export const neutralForEdits = (neutral: Triple): Triple => shortened(neutral)

/** The calibration with what the chart says about one light. */
export function withLight(
  old: CalibrationDocument | null | undefined,
  { reading, kelvin, from_xyz, to_rec2020 }: ColorChart,
  label: string,
  edition: ChartEdition
): CalibrationDocument {
  const light = {
    kelvin: kelvin ?? 5500,
    matrix: reading!.matrix,
    label: label.trim() || null,
    edition,
    average: reading!.average,
    worst: reading!.worst,
    before: reading!.before,
  }
  // A new photo in the same light replaces the older one.
  const others = (old?.lights ?? []).filter((other) =>
    light.label
      ? other.label !== light.label
      : Math.abs(1e6 / other.kelvin - 1e6 / light.kelvin) > 10
  )
  const lights = [...others, light].sort((a, b) => a.kelvin - b.kelvin).slice(-8)
  return { lights, from_xyz, to_rec2020 }
}

/** What a color difference means, in words. */
export function qualityOf(average: number): { good: boolean; text: string } {
  if (average < 1.5) return { good: true, text: 'Very good: the difference can hardly be seen.' }
  if (average < 3) return { good: true, text: 'Good: small differences remain.' }
  if (average < 6) return { good: true, text: 'Usable, but some colors stay a little off.' }
  return {
    good: false,
    text: 'The colors do not fit this chart. Check the corners and the edition of the chart.',
  }
}

const some = (patches: number[]) =>
  patches.length > 4
    ? `${patches.length} patches`
    : patches.map((patch) => PATCH_NAMES[patch]).join(', ')

/** A warning as a sentence that says what helps. */
export function warningText({ kind, patches, stops }: ChartWarning): string {
  switch (kind) {
    case 'too-bright':
      return `Too bright: ${some(patches)}. These patches are left out. Expose a little less.`
    case 'too-dark':
      return 'The chart is very dark. Noise makes the result less exact. Expose more.'
    case 'too-small':
      return 'The chart is small in the photo. Go closer for a more exact result.'
    case 'uneven':
      return `The light on the chart is uneven${
        stops ? ` by ${Math.abs(stops).toFixed(1)} stops` : ''
      }. This is evened out, but even light is better.`
    case 'reflections':
      return 'Something reflects in the dark patches. Tilt the chart a little.'
    case 'covered':
      return `Covered or dirty: ${some(patches)}. These patches are left out.`
  }
}

/** A light in words, for names. */
export function lightName(kelvin: number | null): string {
  if (!kelvin) return ''
  if (kelvin < 3600) return 'Lamp light'
  if (kelvin < 4600) return 'Fluorescent light'
  if (kelvin < 6000) return 'Daylight'
  return 'Shade'
}

export const kelvinText = (kelvin: number) => `${Math.round(kelvin / 50) * 50} K`
