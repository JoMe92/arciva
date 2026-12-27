import {
  areQuickFixStatesEqual,
  createDefaultQuickFixState,
  hasPortableLook,
  isQuickFixGroupDefault,
  quickFixStateFromApi,
  quickFixStateToPayload,
  type QuickFixGroupKey,
  type QuickFixState,
} from './quickFixState'
import { withoutSeed } from './edits/detail'
import {
  LAYER_OF_LOOK,
  lookEqual,
  stepValues,
  withoutLayersOfLook,
  withOwnGrain,
  withSeedOf,
  type SavedValues,
} from './edits/looks'
import { isDrawn, MAX_LAYERS, newId } from './layers/layerState'
import { atStrength } from './lookStrength'
import { t } from '../../shared/i18n'

/** A saved or a built-in look, which photos can get. */
export type Look = { id: string; name: string; category: string; adjustments: SavedValues }

/** Groups that are shown under these names. Others have the name that the user gave them. */
export const LOOK_CATEGORIES: { value: string; label: string }[] = [
  { value: 'color', label: t('Color') },
  { value: 'bw', label: t('Black & White') },
  { value: 'film', label: t('Film') },
]

const isBlackWhite = ({ blackWhite, color }: SavedValues) =>
  (blackWhite as { enabled?: boolean } | undefined)?.enabled ??
  (color as { saturation?: number } | undefined)?.saturation === -1

/** Looks from before there were groups go to the one that suits their values. */
export const categoryOf = ({ category, adjustments }: Look) =>
  category || (isBlackWhite(adjustments) ? 'bw' : 'color')

/** Whether it sets the camera profile, which is part of the development and cannot be mixed in. */
export const setsProfile = ({ adjustments }: Pick<Look, 'adjustments'>) =>
  Boolean(adjustments.profile || adjustments.ownProfile)

/** The noise reduction depends on the photo, and is never part of a look. */
const NOISE = { denoiseLuminance: 0, denoiseColor: 0, defringePurple: 0, defringeGreen: 0 }
/** As it is after saving, so that both sides are rounded in the same way. */
const asSaved = (state: QuickFixState) =>
  quickFixStateFromApi(quickFixStateToPayload(state)) ?? createDefaultQuickFixState()
const contentOf = (layer: QuickFixState['layers'][number]) =>
  JSON.stringify({ ...layer, id: '', preset: undefined })

/**
 * Whoever saves the edits of a photo as a look and then taps it has its values in the sliders
 * already, and would get them twice. If all values of the look are still those of the photo, this
 * is the photo without them, so that the look can take their place. Otherwise it is null.
 */
function withoutValuesOf(
  whole: QuickFixState,
  own: QuickFixState,
  isRaw: boolean
): QuickFixState | null {
  const plain = createDefaultQuickFixState()
  const wanted = {
    ...whole,
    detail: { ...whole.detail, ...NOISE },
    grain: withoutSeed(whole.grain),
  }
  const covered = LOOK_PARTS.flatMap(({ groups }) => groups).filter(
    (group) => (isRaw || group !== 'profile') && !isQuickFixGroupDefault(wanted, group)
  )
  const only = (state: QuickFixState) =>
    Object.assign(
      createDefaultQuickFixState(),
      Object.fromEntries(covered.map((group) => [group, state[group]]))
    )
  if (!areQuickFixStatesEqual(only(asSaved(wanted)), only(asSaved(editsForLook(own))))) return null
  const layers = [...withoutLayersOfLook(own.layers)]
  for (const layer of whole.layers.filter((layer) => !isDrawn(layer))) {
    const at = layers.findIndex((other) => contentOf(other) === contentOf(layer))
    if (at < 0) return null
    layers.splice(at, 1)
  }
  // The profile cannot be part of the step and stays in "Develop".
  const reset = covered.filter((group) => group !== 'profile')
  const { denoiseLuminance, denoiseColor, defringePurple, defringeGreen } = own.detail
  const next = {
    ...own,
    ...Object.fromEntries(reset.map((group) => [group, plain[group]])),
    layers,
  }
  if (reset.includes('detail'))
    next.detail = {
      ...plain.detail,
      denoiseLuminance,
      denoiseColor,
      defringePurple,
      defringeGreen,
    }
  return next
}

/**
 * The photo with another look, or without one. All sliders stay as they are, unless they have the
 * values of the look already: then these move into the look, and the photo stays the same.
 */
export function applyLook(own: QuickFixState, look: Look | null, isRaw: boolean): QuickFixState {
  const layers = withoutLayersOfLook(own.layers)
  if (!look) return { ...own, look: null, layers }
  const again = own.look?.id === look.id ? own.look : null
  const whole = quickFixStateFromApi(look.adjustments) ?? createDefaultQuickFixState()
  // Older looks can have layers for the whole photo or with a gradient.
  const added = whole.layers
    .filter((layer) => !isDrawn(layer))
    .map((layer) => ({
      ...layer,
      id: newId(),
      preset: LAYER_OF_LOOK,
    }))
  const { id, name } = look
  const strength = again?.strength ?? 1
  const plainStep = { id, name, strength, adjustments: stepValues(look.adjustments) }
  const step = withOwnGrain(plainStep, own.look)
  if (again && lookEqual(step, again)) return own
  const rest = withoutValuesOf(whole, own, isRaw)
  if (rest) {
    // Grain of the photo itself keeps its pattern, also the one of older photos without a seed.
    const kept = isQuickFixGroupDefault(own, 'grain') ? step : withSeedOf(plainStep, own.grain)
    return {
      ...rest,
      look: kept && { ...kept, strength: 1 },
      layers: [...added, ...rest.layers].slice(-MAX_LAYERS),
    }
  }
  return {
    ...own,
    profile: isRaw && setsProfile(look) ? whole.profile : own.profile,
    look: step,
    layers: [...added, ...layers].slice(-MAX_LAYERS),
  }
}

/** What can be part of a saved look, as the user chooses it. */
export const LOOK_PARTS: { key: string; label: string; groups: QuickFixGroupKey[] }[] = [
  { key: 'profile', label: t('Camera profile'), groups: ['profile'] },
  { key: 'light', label: t('Light', undefined, 'brightness'), groups: ['exposure'] },
  { key: 'tones', label: t('Levels and curves'), groups: ['levels', 'curves'] },
  {
    key: 'color',
    label: t('Color'),
    groups: ['color', 'hsl', 'pointColors', 'colorGrading', 'splitToning'],
  },
  { key: 'blackWhite', label: t('Black & White'), groups: ['blackWhite'] },
  { key: 'lut', label: t('Lookup Table'), groups: ['lut'] },
  { key: 'detail', label: t('Sharpness and clarity'), groups: ['detail'] },
  { key: 'grain', label: t('Grain'), groups: ['grain'] },
  { key: 'vignette', label: t('Vignette'), groups: ['vignette'] },
]

/**
 * The edits of a photo that a look can keep. If the photo has a look itself, its values fill the
 * tools that the user did not touch, as strong as they are now.
 */
export function editsForLook(state: QuickFixState): QuickFixState {
  const plain = createDefaultQuickFixState()
  const strength = state.look?.strength ?? 1
  const used = state.look && quickFixStateFromApi(state.look.adjustments)
  const below = used ? atStrength(used, strength) : plain
  const next: Record<string, unknown> = { ...plain }
  for (const group of LOOK_PARTS.flatMap(({ groups }) => groups))
    next[group] = (isQuickFixGroupDefault(state, group) ? below : state)[group]
  const edits = next as QuickFixState
  const { lut } = edits
  return {
    ...edits,
    detail: { ...edits.detail, ...NOISE },
    // The pattern belongs to the photo. Grain that was switched off is no part of a look.
    grain: withoutSeed(edits.grain),
    // `atStrength` leaves the table as it is.
    lut: lut && lut === below.lut ? { ...lut, intensity: lut.intensity * strength } : lut,
  }
}

/** The parts that the edits of this photo have. */
export const partsOf = (state: QuickFixState | null | undefined) => {
  if (!state || !(state.look || hasPortableLook(state))) return []
  const edits = editsForLook(state)
  return LOOK_PARTS.filter(({ groups }) =>
    groups.some((group) => !isQuickFixGroupDefault(edits, group))
  )
}

/** The chosen parts, as a look is saved. */
export function valuesOfParts(state: QuickFixState, parts: ReadonlySet<string>): SavedValues {
  const edits: Record<string, unknown> = { ...createDefaultQuickFixState() }
  const from = editsForLook(state)
  for (const { key, groups } of LOOK_PARTS)
    if (parts.has(key)) for (const group of groups) edits[group] = from[group]
  return quickFixStateToPayload(edits as QuickFixState) ?? {}
}

/** What the small picture of a look shows: the photo after a tap, with the look at full strength. */
export function previewOf(own: QuickFixState, look: Look | null): QuickFixState {
  const next = applyLook(own, look, false)
  if (!next.look) return next
  const { grain } = next.look.adjustments
  // Always the same pattern, so that the picture is not rendered again for it.
  const adjustments = grain
    ? { ...next.look.adjustments, grain: { ...grain, seed: 0 } }
    : next.look.adjustments
  return { ...next, look: { ...next.look, strength: 1, adjustments } }
}
