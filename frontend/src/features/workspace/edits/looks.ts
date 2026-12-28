import { t } from '../../../shared/i18n'
import { profileFromPayload, type QuickFixProfileState } from './develop'
import type { QuickFixState } from './types'
import { deepEqual, sanitizeNumber } from './values'

/** What a look brings along besides the values of the sliders: a table. */

/** A table that gives each of the finished colors another one. */
export type QuickFixLutState = { content: string; name: string; intensity: number }

export const lutToPayload = (state: QuickFixLutState | null) =>
  state ? { lut: { externalId: state.content, name: state.name, intensity: state.intensity } } : {}

export const lutFromPayload = (payload: any): QuickFixLutState | null =>
  typeof payload?.externalId === 'string'
    ? {
        content: payload.externalId,
        name: typeof payload.name === 'string' ? payload.name : t('Lookup table'),
        intensity: sanitizeNumber(payload.intensity, 1),
      }
    : null

/** Values as they are saved. A look keeps a copy of its own, so that it can change later. */
export type SavedValues = Record<string, unknown>

/** A step over the user's own light and color, which leaves all sliders free. */
export type QuickFixLookState = {
  /** Of a saved look, or the name of a built-in one. Only to show which one it is. */
  id: string
  name: string
  /** From 0 to 1. */
  strength: number
  adjustments: SavedValues
  /** The camera profile that it set in "Develop", and the one before it, as they are saved. */
  profiles?: { set: SavedValues; before: SavedValues }
}

/** The values that a look can mix with the photo before it. */
const STEP_VALUES = [
  'exposure',
  'color',
  'levels',
  'curves',
  'hsl',
  'pointColors',
  'blackWhite',
  'colorGrading',
  'splitToning',
  'sharpen',
  'texture',
  'clarity',
  'dehaze',
  'lut',
  'grain',
  'vignette',
]

export const stepValues = (saved: SavedValues): SavedValues =>
  Object.fromEntries(STEP_VALUES.flatMap((name) => (saved[name] ? [[name, saved[name]]] : [])))

export const lookToPayload = (state: QuickFixLookState | null) =>
  state ? { look: { ...state, name: state.name || undefined } } : {}

export const lookFromPayload = (payload: any): QuickFixLookState | null =>
  payload && typeof payload === 'object'
    ? {
        id: typeof payload.id === 'string' ? payload.id : '',
        name: typeof payload.name === 'string' ? payload.name : '',
        strength: sanitizeNumber(payload.strength, 1),
        adjustments: payload.adjustments ?? {},
        ...(payload.profiles && {
          profiles: { set: payload.profiles.set ?? {}, before: payload.profiles.before ?? {} },
        }),
      }
    : null

/** The same text for the same values: the server sorts them, and writes what is missing as null. */
const sorted = (value: unknown): string =>
  JSON.stringify(value, (_, part) =>
    part && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(
          Object.entries(part)
            .filter(([, entry]) => entry !== null && entry !== undefined)
            .sort(([a], [b]) => (a < b ? -1 : 1))
        )
      : part
  )

export const lookEqual = (a: QuickFixLookState | null, b: QuickFixLookState | null) =>
  a === b || (Boolean(a && b) && sorted(a) === sorted(b))

/** Marks the layers that came with a look, so that they leave with it. */
export const LAYER_OF_LOOK = 'look'
export const withoutLayersOfLook = <T extends { preset?: string }>(layers: T[]): T[] =>
  layers.some(({ preset }) => preset === LAYER_OF_LOOK)
    ? layers.filter(({ preset }) => preset !== LAYER_OF_LOOK)
    : layers

const savedProfile = ({ id, own }: QuickFixProfileState): SavedValues =>
  own ? { ownProfile: own } : id ? { profile: id } : {}

/** The camera profile without the look: the one before it, unless the user chose another since. */
export function profileBelow({ look, profile }: Pick<QuickFixState, 'look' | 'profile'>) {
  const { profiles } = look ?? {}
  if (!profiles || !deepEqual(profileFromPayload(profiles.set), profile)) return profile
  return profileFromPayload(profiles.before)
}

/** The photo without its look and all that came with it. */
export const withoutStep = (state: QuickFixState): QuickFixState => ({
  ...state,
  look: null,
  profile: profileBelow(state),
  layers: withoutLayersOfLook(state.layers),
})

/** Notes the profile that a look sets, so that it can leave with the look. */
export function withProfileOfLook(
  look: QuickFixLookState | null,
  set: QuickFixProfileState,
  before: QuickFixProfileState
): QuickFixLookState | null {
  if (!look || deepEqual(set, before)) return look
  return { ...look, profiles: { set: savedProfile(set), before: savedProfile(before) } }
}

/** The look of another photo for this one, with its own grain and the profile it had before. */
export function lookForPhoto(
  look: QuickFixLookState | null,
  photo: Pick<QuickFixState, 'look' | 'profile'>
): QuickFixLookState | null {
  const next = withOwnGrain(look, photo.look)
  if (!next?.profiles) return next
  const { set } = next.profiles
  return { ...next, profiles: { set, before: savedProfile(profileBelow(photo)) } }
}

const grainOf = (look: QuickFixLookState | null) =>
  look?.adjustments.grain as { seed?: number } | undefined

/** The look with this pattern of grain, or without one of its own. */
export function withSeedOf(look: QuickFixLookState, { seed }: { seed?: number }) {
  const grain = grainOf(look)
  if (!grain) return look
  return { ...look, adjustments: { ...look.adjustments, grain: { ...grain, seed } } }
}

/** Each photo has its own pattern of grain. The same one on all of them would look like dirt. */
export function withOwnGrain(
  look: QuickFixLookState | null,
  own: QuickFixLookState | null
): QuickFixLookState | null {
  if (!look || !grainOf(look)) return look
  // One that came from the sliders of the photo may have none, and keeps its pattern.
  const before = grainOf(own)
  return withSeedOf(look, before ?? { seed: crypto.getRandomValues(new Uint32Array(1))[0] })
}
