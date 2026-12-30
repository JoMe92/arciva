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
import { isOwnGrain, withoutSeed } from './edits/detail'
import {
  LAYER_OF_LOOK,
  lookEqual,
  profileBelow,
  stepValues,
  withoutLayersOfLook,
  withoutStep,
  withOwnGrain,
  withProfileOfLook,
  withSeedOf,
  type QuickFixLookState,
  type SavedValues,
} from './edits/looks'
import { isDrawn, MAX_LAYERS, newId } from './layers/layerState'
import { t } from '../../shared/i18n'

/** A saved or a built-in look, which photos can get. */
export type Look = {
  id: string
  name: string
  category: string
  adjustments: SavedValues
  /** The part that was in the sliders of its photo, if that had a look as well. */
  own?: SavedValues | null
}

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

/** Whether a strength changes anything: a camera profile and layers are there or not. */
export const canMix = ({ adjustments }: Pick<Look, 'adjustments'>) =>
  Object.keys(stepValues(adjustments)).length > 0

/** Such a look does nothing for a photo that is no RAW file. */
export const onlySetsProfile = (look: Pick<Look, 'adjustments'>) =>
  setsProfile(look) &&
  !canMix(look) &&
  !(look.adjustments.layers as unknown[] | undefined | null)?.length

/** The noise reduction depends on the photo, and is never part of a look. */
const NOISE = { denoiseLuminance: 0, denoiseColor: 0, defringePurple: 0, defringeGreen: 0 }
/** As it is after saving, so that both sides are rounded in the same way. */
const asSaved = (state: QuickFixState) =>
  quickFixStateFromApi(quickFixStateToPayload(state)) ?? createDefaultQuickFixState()
const contentOf = (layer: QuickFixState['layers'][number]) =>
  JSON.stringify({ ...layer, id: '', preset: undefined })

/**
 * Whoever saves the edits of a photo as a look and then taps it has its values in the sliders
 * already, and would get them twice. If all values that came from sliders are still those of the
 * photo, this is the photo without them, so that the look can take their place. Otherwise it is
 * null. What a look had from another look was never in the sliders.
 */
function withoutValuesOf(look: Look, own: QuickFixState, isRaw: boolean): QuickFixState | null {
  const plain = createDefaultQuickFixState()
  const wanted = quickFixStateFromApi(look.own ?? look.adjustments) ?? plain
  // Only the sliders are compared here. Layers are matched separately below.
  const portable = ({ detail, grain, ...state }: QuickFixState) =>
    asSaved({
      ...state,
      detail: { ...detail, ...NOISE },
      grain: withoutSeed(grain),
      layers: [],
      retouch: [],
    })
  const [theirs, mine] = [portable(wanted), portable(own)]
  const covered = GROUPS.filter(
    (group) => (isRaw || group !== 'profile') && !isQuickFixGroupDefault(theirs, group)
  )
  const added = wanted.layers.filter((layer) => !isDrawn(layer))
  if (!covered.length && !added.length) return null
  const only = (state: QuickFixState) =>
    Object.assign(
      createDefaultQuickFixState(),
      Object.fromEntries(covered.map((group) => [group, state[group]]))
    )
  if (!areQuickFixStatesEqual(only(theirs), only(mine))) return null
  const layers = [...withoutLayersOfLook(own.layers)]
  for (const layer of added) {
    const content = contentOf(layer)
    const at = layers.findIndex((other) => !isDrawn(other) && contentOf(other) === content)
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
  if (!look) return withoutStep(own)
  if (!isRaw && onlySetsProfile(look)) return own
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
  if (again && lookEqual(step, { ...again, profiles: undefined })) return own
  const rest = withoutValuesOf(look, own, isRaw)
  if (rest) {
    // Grain of the photo itself keeps its pattern, also the one of older photos without a seed.
    const kept = isQuickFixGroupDefault(own, 'grain') ? step : withSeedOf(plainStep, own.grain)
    return {
      ...rest,
      look: kept && { ...kept, strength: 1 },
      layers: [...added, ...rest.layers].slice(-MAX_LAYERS),
    }
  }
  const before = profileBelow(own)
  const profile = isRaw && setsProfile(look) ? whole.profile : before
  return {
    ...own,
    profile,
    look: withProfileOfLook(step, profile, before),
    layers: [...added, ...withoutLayersOfLook(own.layers)].slice(-MAX_LAYERS),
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

const GROUPS = LOOK_PARTS.flatMap(({ groups }) => groups)

/** The look of the photo as sliders, or a photo without edits. */
const valuesOfLook = ({ look }: QuickFixState) =>
  (look && look.strength > 0 && quickFixStateFromApi(look.adjustments)) ||
  createDefaultQuickFixState()

/** Only the groups of these parts, as they are saved. */
function chosenValues(state: QuickFixState, parts: ReadonlySet<string>): SavedValues {
  const edits: Record<string, unknown> = createDefaultQuickFixState()
  for (const { key, groups } of LOOK_PARTS)
    if (parts.has(key)) for (const group of groups) edits[group] = state[group]
  const chosen = edits as QuickFixState
  return (
    quickFixStateToPayload({
      ...chosen,
      detail: { ...chosen.detail, ...NOISE },
      // The pattern belongs to the photo. Grain that was switched off is no part of a look.
      grain: withoutSeed(chosen.grain),
    }) ?? {}
  )
}

/** The parts that the edits of this photo have, with those of its look. */
export const partsOf = (state: QuickFixState | null | undefined) => {
  if (!state || !(state.look || hasPortableLook(state))) return []
  const own = { ...state, detail: { ...state.detail, ...NOISE }, grain: withoutSeed(state.grain) }
  const inLook = { ...valuesOfLook(state) }
  if (isOwnGrain(state.grain)) inLook.grain = own.grain
  return LOOK_PARTS.filter(({ groups }) =>
    groups.some(
      (group) => !isQuickFixGroupDefault(own, group) || !isQuickFixGroupDefault(inLook, group)
    )
  )
}

/** What the server saves: the own edits, and the look of the photo over them. */
export type LookValues = { adjustments: SavedValues; over?: Omit<QuickFixLookState, 'profiles'> }

/** The chosen parts, as a look is saved. The server makes a single look of both. */
export function valuesOfParts(state: QuickFixState, parts: ReadonlySet<string>): LookValues {
  const own = chosenValues(state, parts)
  // Own grain hides that of the look, also if it was switched off.
  const shown = isOwnGrain(state.grain) ? [...parts].filter((key) => key !== 'grain') : parts
  const inLook = chosenValues(valuesOfLook(state), new Set(shown))
  if (!state.look || !Object.keys(inLook).length) return { adjustments: own }
  const { id, name, strength } = state.look
  return { adjustments: own, over: { id, name, strength, adjustments: inLook } }
}

/**
 * Whether the saved look can differ from the photo in fine details: the sharpness and clarity of a
 * look are calculated after its colors, and in a single step before them.
 */
export function mixesDetails(state: QuickFixState, parts: ReadonlySet<string>): boolean {
  const { adjustments, over } = valuesOfParts(state, parts)
  const { detail } = valuesOfLook(state)
  return Boolean(
    over &&
    parts.has('detail') &&
    (detail.clarity || detail.texture || detail.dehaze || detail.sharpenAmount) &&
    (over.strength < 1 || Object.keys(adjustments).length)
  )
}

/** Whether these edits turn the photo black and white, itself or with its look. */
export const isBlackAndWhite = (state: QuickFixState) =>
  state.blackWhite.enabled || valuesOfLook(state).blackWhite.enabled

/** The look that takes colors from the photo after all of its own tools, or null. */
export const grayLookOf = ({ look }: QuickFixState) =>
  look && look.strength > 0 && isBlackWhite(look.adjustments) ? look : null

/** Whether the look has colors of its own, also over a photo in black and white. */
export function lookTints(state: QuickFixState): boolean {
  const look = valuesOfLook(state)
  return (
    Boolean(look.lut) ||
    !(['colorGrading', 'splitToning'] as const).every((group) =>
      isQuickFixGroupDefault(look, group)
    ) ||
    (!look.blackWhite.enabled && (look.color.temperature !== 0 || look.color.tint !== 0))
  )
}

/** What the small picture of a look shows: the photo after a tap, with the look at full strength. */
export function previewOf(own: QuickFixState, look: Look | null, isRaw = false): QuickFixState {
  const next = applyLook(own, look, isRaw)
  // Painted and found masks still count towards the layer limit when applying the look.
  // Only omit them afterwards. A new id on every tap would defeat the thumbnail cache.
  const layers = next.layers
    .filter((layer) => layer.enabled && layer.opacity > 0 && !isDrawn(layer))
    .map((layer, at) => (layer.preset === LAYER_OF_LOOK ? { ...layer, id: `look-${at}` } : layer))
  if (!next.look) return { ...next, layers }
  const { grain } = next.look.adjustments
  // Always the same pattern, so that the picture is not rendered again for it.
  const adjustments = grain
    ? { ...next.look.adjustments, grain: { ...grain, seed: 0 } }
    : next.look.adjustments
  return { ...next, layers, look: { ...next.look, strength: 1, adjustments } }
}
