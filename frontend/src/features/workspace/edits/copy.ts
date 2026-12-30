import { t } from '../../../shared/i18n'
import { mirrorCrop, type MirrorAxis } from '../cropUtils'
import type { FilmState } from '../film/types'
import { combineLayers, isDrawn } from '../layers/layerState'
import { hasQuickFixAdjustments, isQuickFixGroupDefault } from './compare'
import { colorsChangeGrays, showInBlackWhite, withMixOf } from './colorOrGray'
import { cloneQuickFixState, createDefaultQuickFixState, DEFAULT_STATE } from './defaults'
import { withOwnSeed } from './detail'
import type { QuickFixGroupKey, QuickFixState } from './types'
import { lookEqual, lookForPhoto } from './looks'
import { deepEqual } from './values'

/** Edits that go to another photo, or to the other side of this one. */

/**
 * Mirrors a photo as it is shown, with its crop, angle and perspective. Masks and repairs
 * belong to places in the photo and go along by themselves.
 */
export function mirrorEdits(state: QuickFixState, axis: MirrorAxis): QuickFixState {
  const next = cloneQuickFixState(state)
  next.crop = mirrorCrop(state.crop, axis)
  if (axis === 'horizontal') {
    next.geometry.flipHorizontal = !state.geometry.flipHorizontal
    next.geometry.horizontal = 0 - state.geometry.horizontal
  } else {
    next.geometry.flipVertical = !state.geometry.flipVertical
    next.geometry.vertical = 0 - state.geometry.vertical
  }
  return next
}

/**
 * Transfers an edit to another photo: only the groups that differ between
 * `before` and `after` change, everything else on the photo stays. Repairs, and layers
 * that were painted or found, only fit the photo they were made for.
 */
export function copyChangedGroups(
  before: QuickFixState,
  after: QuickFixState,
  target: QuickFixState
): QuickFixState {
  if (!deepEqual(before.blackWhite, after.blackWhite)) {
    const { enabled } = after.blackWhite
    const switched = before.blackWhite.enabled !== enabled
    if (switched || (colorsChangeGrays(before) && !colorsChangeGrays(after))) {
      // Every photo sets its own colors aside, so those of the open one are no change to pass on.
      before = showInBlackWhite(before, enabled)
      target = showInBlackWhite(target, enabled)
    }
    before = { ...before, blackWhite: after.blackWhite }
    target = withMixOf(target, after)
  }
  const next: Record<string, unknown> = { ...target }
  for (const group of Object.keys(after) as QuickFixGroupKey[]) {
    if (!deepEqual(before[group], after[group])) next[group] = after[group]
  }
  if (before.film && after.film && target.film && next.film !== target.film) {
    // Every scan has its own values, so only those that were changed go along.
    const changes = Object.entries(after.film).filter(
      ([name, value]) => !deepEqual(value, before.film![name as keyof FilmState])
    )
    next.film = { ...target.film, ...Object.fromEntries(changes) }
  }
  if (next.grain !== target.grain) next.grain = withOwnSeed(after.grain, target.grain)
  if (next.look !== target.look) next.look = lookForPhoto(after.look, target)
  if (before.look && after.look && target.look) {
    // Only the strength was moved, and another photo may have another look.
    const { strength } = after.look
    if (lookEqual({ ...before.look, strength }, after.look))
      next.look = { ...target.look, strength }
  }
  next.retouch = target.retouch
  if (next.layers !== target.layers) {
    // Adding or retouching a portrait must leave other photos' gradients in place.
    const portable = (state: QuickFixState) => state.layers.filter((layer) => !isDrawn(layer))
    next.layers = deepEqual(portable(before), portable(after))
      ? target.layers
      : combineLayers(after.layers, target.layers)
  }
  return cloneQuickFixState(next as QuickFixState)
}

/**
 * The look of `look` with what belongs to the photo of `framing`: film, calibration, crop, geometry,
 * repairs, and layers that were painted or found in it. A look without a camera profile suits all of
 * them, so the one of `framing` stays.
 */
export function withFraming(look: QuickFixState, framing: QuickFixState): QuickFixState {
  const profile = isQuickFixGroupDefault(look, 'profile') ? framing.profile : look.profile
  return cloneQuickFixState({
    ...look,
    profile,
    grain: withOwnSeed(look.grain, framing.grain),
    look: lookForPhoto(look.look, framing),
    film: framing.film,
    calibration: framing.calibration,
    crop: framing.crop,
    geometry: framing.geometry,
    retouch: framing.retouch,
    layers: combineLayers(look.layers, framing.layers),
  })
}

/** Edits that can go to other photos one by one, as they are named in the edit panel. */
const COPIED_GROUPS: { group: QuickFixGroupKey; title: string }[] = [
  { group: 'film', title: t('Film development') },
  { group: 'profile', title: t('Profile') },
  { group: 'calibration', title: t('Calibration') },
  { group: 'look', title: t('Look') },
  { group: 'exposure', title: t('Exposure') },
  { group: 'color', title: t('Color') },
  { group: 'levels', title: t('Levels') },
  { group: 'curves', title: t('Curves') },
  { group: 'hsl', title: 'HSL' },
  { group: 'pointColors', title: t('Point Color') },
  { group: 'blackWhite', title: t('Black & White') },
  { group: 'colorGrading', title: t('Color Grading') },
  { group: 'detail', title: t('Detail & Denoise') },
  { group: 'splitToning', title: t('Split Toning') },
  { group: 'lut', title: t('Lookup Table') },
  { group: 'grain', title: t('Grain') },
  { group: 'vignette', title: t('Vignette') },
  { group: 'layers', title: t('Layers') },
  { group: 'crop', title: t('Crop & Align') },
  { group: 'geometry', title: t('Geometry') },
]

/**
 * Whether two states differ only in what is judged by the finest detail of the photo: grain,
 * sharpness, structure, clarity and noise, also of a layer.
 */
export function differsInFineDetail(before: QuickFixState, after: QuickFixState): boolean {
  const { detail } = DEFAULT_STATE
  const without = <T extends { detail: QuickFixState['detail'] }>(edits: T): T => {
    const { dehaze, defringePurple, defringeGreen } = edits.detail
    return { ...edits, detail: { ...detail, dehaze, defringePurple, defringeGreen } }
  }
  const rest = (state: QuickFixState) => ({
    ...without(state),
    grain: null,
    layers: state.layers.map((layer) => ({ ...layer, look: without(layer.look) })),
  })
  return !deepEqual(before, after) && deepEqual(rest(before), rest(after))
}

// The menu only needs to know what would transfer. Applying the edits here
// would clone every layer and even pick a new grain pattern on each photo step.
const canCopyGroup = (state: QuickFixState, group: QuickFixGroupKey) =>
  group === 'layers'
    ? state.layers.some((layer) => !isDrawn(layer))
    : !isQuickFixGroupDefault(state, group)

/** Those that were changed in a photo. Repairs only fit the photo they were made for. */
export function groupsToCopy(state: QuickFixState | null | undefined) {
  if (!state || state === DEFAULT_STATE) return []
  return COPIED_GROUPS.filter(({ group }) => canCopyGroup(state, group))
}

type Colored = Pick<QuickFixState, 'blackWhite'>

/** As the panel calls it: in black and white, the wheels tone the grays. */
const nameOf = (group: QuickFixGroupKey, title: string, { blackWhite }: Colored) =>
  group === 'colorGrading' && blackWhite.enabled ? t('Toning') : title

/** What a step is called that resets a tool, for the notice after it was taken back. */
export function describeReset(group: QuickFixGroupKey, state: Colored): string {
  const title = COPIED_GROUPS.find((known) => known.group === group)?.title ?? t('Retouch')
  return t('Reset {label}', { label: nameOf(group, title, state) })
}

const changedGroups = (before: Partial<QuickFixState>, after: Partial<QuickFixState>) =>
  COPIED_GROUPS.filter(({ group }) =>
    group === 'look'
      ? !lookEqual(before.look ?? null, after.look ?? null)
      : !deepEqual(before[group], after[group])
  )

/** What a step changed, for the notice after it was taken back. */
export function describeChange(before: QuickFixState, after: QuickFixState): string {
  const changed = changedGroups(before, after)
  if (changed.length !== 1) return t('Quick Fix Adjustment')
  const [{ group, title }] = changed
  if (group === 'layers' && before.layers.length === after.layers.length) {
    // The sliders act on a layer: it is still their tool that was used.
    const own = after.layers.flatMap((layer, at) =>
      changedGroups(before.layers[at].look, layer.look)
    )
    if (own.length === 1) {
      const colored = after.layers.find(
        ({ look }, at) => !deepEqual(before.layers[at].look, look)
      )!.look
      return nameOf(own[0].group, own[0].title, colored)
    }
  }
  if (group !== 'look' || !after.look || before.look?.id !== after.look.id)
    return nameOf(group, title, after)
  return t('Strength of “{name}”', { name: after.look.name || t('Look') })
}

/** Replaces the chosen groups of `target`. The caller fits the crop to the photo. */
export function copyGroups(
  source: QuickFixState,
  target: QuickFixState,
  groups: ReadonlySet<QuickFixGroupKey>
): QuickFixState {
  const start = groups.has('blackWhite') ? withMixOf(target, source) : target
  const next: Record<string, unknown> = { ...start }
  for (const group of groups) if (group !== 'blackWhite') next[group] = source[group]
  if (groups.has('grain')) next.grain = withOwnSeed(source.grain, target.grain)
  if (groups.has('look')) next.look = lookForPhoto(source.look, target)
  next.retouch = target.retouch
  if (groups.has('layers')) next.layers = combineLayers(source.layers, target.layers)
  return cloneQuickFixState(next as QuickFixState)
}

/** The photo without edits, framed as it is now. Of film, this is the scan. */
export const withoutLook = (state: QuickFixState): QuickFixState => ({
  ...withFraming(createDefaultQuickFixState(), state),
  film: null,
  profile: { id: null },
  calibration: { camera: null, neutral: null },
  retouch: [],
  layers: [],
})

/** Whether there are edits other than crop, geometry and the development of film. */
export const hasLook = (state: QuickFixState | null | undefined): state is QuickFixState =>
  Boolean(state) &&
  hasQuickFixAdjustments({
    ...state!,
    film: null,
    crop: DEFAULT_STATE.crop,
    geometry: DEFAULT_STATE.geometry,
  })

// These four groups stay with the target in withFraming unless explicitly chosen.
const LOOK_GROUPS = COPIED_GROUPS.filter(
  ({ group }) => !['film', 'calibration', 'crop', 'geometry'].includes(group)
)

/** Whether there are edits that suit other photos too. */
export const hasPortableLook = (state: QuickFixState | null | undefined): state is QuickFixState =>
  !!state && state !== DEFAULT_STATE && LOOK_GROUPS.some(({ group }) => canCopyGroup(state, group))
