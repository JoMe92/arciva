import {
  createDefaultQuickFixState,
  hasPortableLook,
  isQuickFixGroupDefault,
  quickFixStateFromApi,
  quickFixStateToPayload,
  type QuickFixGroupKey,
  type QuickFixState,
} from './quickFixState'
import {
  LAYER_OF_LOOK,
  lookEqual,
  stepValues,
  withoutLayersOfLook,
  withOwnGrain,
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

/**
 * The photo with another look, or without one. All sliders stay as they are. The noise reduction
 * of a look depends on the photo it was made from and is left out.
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
  const step = withOwnGrain(
    { id, name, strength, adjustments: stepValues(look.adjustments) },
    own.look
  )
  if (again && lookEqual(step, again)) return own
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
  const none = { denoiseLuminance: 0, denoiseColor: 0, defringePurple: 0, defringeGreen: 0 }
  const { lut } = edits
  return {
    ...edits,
    detail: { ...edits.detail, ...none },
    // `atStrength` leaves the table as it is.
    lut: lut && lut === below.lut ? { ...lut, intensity: lut.intensity * strength } : lut,
  }
}

/** The parts that the edits of this photo have. */
export const partsOf = (state: QuickFixState | null | undefined) => {
  if (!state || (!hasPortableLook(state) && !state.look)) return []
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
