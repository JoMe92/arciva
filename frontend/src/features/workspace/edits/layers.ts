import type { Layer, LayerLook } from '../layers/types'
import { areQuickFixStatesEqual, isQuickFixGroupDefault } from './compare'
import { createDefaultQuickFixState, DEFAULT_STATE } from './defaults'
import type { QuickFixState } from './types'

/** The edits of a layer, and the same controls for the photo and for a layer. */

/** The groups that a layer has as well. */
export const LAYER_GROUPS = [
  'exposure',
  'color',
  'levels',
  'curves',
  'hsl',
  'pointColors',
  'blackWhite',
  'colorGrading',
  'splitToning',
  'detail',
] as const satisfies (keyof LayerLook)[]

export function lookOf(state: LayerLook): LayerLook {
  return Object.fromEntries(LAYER_GROUPS.map((group) => [group, state[group]])) as LayerLook
}

export const createLayerLook = (): LayerLook => lookOf(createDefaultQuickFixState())

/** Whether a layer changes anything where it applies. */
export function hasLayerLook({ look }: { look: LayerLook }) {
  const state = { ...DEFAULT_STATE, ...look }
  return LAYER_GROUPS.some((group) => !isQuickFixGroupDefault(state, group))
}

/** The other colour mode keeps its mix or colours (EDIT-15). */
function resetLayerLook({ blackWhite }: LayerLook): LayerLook {
  const look = createLayerLook()
  if (blackWhite.enabled) {
    look.blackWhite.enabled = true
    if (blackWhite.aside) look.blackWhite.aside = blackWhite.aside
  } else look.blackWhite = blackWhite
  return look
}

export function canResetLayer({ look, opacity }: Layer) {
  if (opacity !== 1) return true
  const reset = { ...DEFAULT_STATE, ...resetLayerLook(look) }
  return !areQuickFixStatesEqual({ ...DEFAULT_STATE, ...look }, reset)
}

export function resetLayerValues(layer: Layer): Layer {
  return { ...layer, look: resetLayerLook(layer.look), opacity: 1 }
}

/** The photo as if the adjustments of the layer were its own, for the same controls. */
export function focusLayer(state: QuickFixState, layerId: string | null): QuickFixState {
  const layer = state.layers.find(({ id }) => id === layerId)
  return layer ? { ...state, ...layer.look } : state
}

/** The opposite of `focusLayer`: `focused` with its adjustments in the layer. */
export function unfocusLayer(
  state: QuickFixState,
  layerId: string | null,
  focused: QuickFixState
): QuickFixState {
  if (!state.layers.some(({ id }) => id === layerId)) return focused
  const layers = focused.layers.map((layer) =>
    layer.id === layerId ? { ...layer, look: lookOf(focused) } : layer
  )
  return { ...focused, ...lookOf(state), layers }
}
