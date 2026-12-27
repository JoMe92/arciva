import type { Layer, MaskPart, MaskType } from './types'
import { t } from '../../../shared/i18n'

/** The renderer and the server have the same limit. */
export const MAX_LAYERS = 16
export const MAX_MASK_PARTS = 20

export const MASK_NAMES: Record<MaskType, string> = {
  linear: t('Gradient'),
  radial: t('Circle'),
  brush: t('Brush'),
  image: t('Object'),
  luma: t('Brightness'),
  color: t('Color'),
}

/** What a new layer begins with. A template of a layer names it with the same words. */
export type LayerStart = Exclude<MaskType, 'image'> | 'object' | 'background' | 'whole'

export const START_NAMES: Record<LayerStart, string> = {
  object: MASK_NAMES.image,
  background: t('Background'),
  brush: MASK_NAMES.brush,
  linear: MASK_NAMES.linear,
  radial: MASK_NAMES.radial,
  luma: MASK_NAMES.luma,
  color: MASK_NAMES.color,
  whole: t('Whole photo'),
}

/** A new part, placed so that all of its handles are on the photo. */
export function createMaskPart(type: Exclude<MaskType, 'image'>): MaskPart {
  switch (type) {
    case 'linear':
      return { type, from: [0.5, 0.2], to: [0.5, 0.5] }
    case 'radial':
      return { type, center: [0.5, 0.5], radius: [0.2, 0.2], angle: 0, feather: 0.5 }
    case 'brush':
      return { type, strokes: [] }
    case 'luma':
      return { type, min: 0.6, max: 1, feather: 0.2 }
    case 'color':
      return { type, color: [0.3, 0.5, 0.8], tolerance: 0.07, feather: 0.06 }
  }
}

/** Painted or found in one photo, so that it fits no other. */
export const isDrawnPart = ({ type }: MaskPart) => type === 'brush' || type === 'image'
export const isDrawn = (layer: Layer) => layer.mask.some(isDrawnPart)

/** Layers of another photo, or of a look, together with those that belong to this one. */
export const combineLayers = (from: Layer[], own: Layer[]): Layer[] =>
  [...from.filter((layer) => !isDrawn(layer)), ...own.filter(isDrawn)].slice(-MAX_LAYERS)

export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')

/** `Sky`, or `Sky 2` if there is one already. */
export function freeName(name: string, layers: Layer[]): string {
  const taken = new Set(layers.map((layer) => layer.name))
  let result = name
  for (let number = 2; taken.has(result); number++) result = `${name} ${number}`
  return result
}

export function moveLayer(layers: Layer[], id: string, by: 1 | -1): Layer[] {
  const from = layers.findIndex((layer) => layer.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= layers.length) return layers
  const next = [...layers]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

/** Puts a layer at another place of the stack, counted from the bottom. */
export function placeLayer(layers: Layer[], id: string, to: number): Layer[] {
  const moved = layers.find((layer) => layer.id === id)
  if (!moved) return layers
  const others = layers.filter((layer) => layer !== moved)
  const place = Math.max(0, Math.min(to, others.length))
  return layers.indexOf(moved) === place
    ? layers
    : [...others.slice(0, place), moved, ...others.slice(place)]
}

/** A mask that covers nothing until something is painted. */
export const emptyMask = (): MaskPart[] => [createMaskPart('brush')]

/** Brush strokes that are still to come. */
export const isBlank = (mask: MaskPart[]) =>
  mask.length === 1 &&
  mask[0].type === 'brush' &&
  !mask[0].strokes.length &&
  !mask[0].invert &&
  (mask[0].op ?? 'add') === 'add'

/** The mask with another part. The empty brush of a new layer makes room for it. */
export function withNewPart(mask: MaskPart[], part: MaskPart): MaskPart[] {
  const adds = (part.op ?? 'add') === 'add'
  return adds && isBlank(mask) ? [part] : [...mask, part]
}

/** A brush that has painted nothing yet, and only waits. */
export const isUnused = (part: MaskPart | undefined) =>
  part?.type === 'brush' && !part.strokes.length && !part.invert

/**
 * The part with which a tool goes on, or null if there is none and room for no other. A brush
 * needs one that no later part undoes: what it adds has to be seen, and what it takes away has
 * to be gone, whatever made it.
 */
export function partFor(
  mask: MaskPart[],
  type: MaskType,
  remove: boolean
): { at: number } | { mask: MaskPart[] } | null {
  const takes = ({ op }: MaskPart) => op === 'subtract'
  if (type === 'brush') {
    // It erases what it painted itself, also if other parts only limit where that counts.
    if (mask[0]?.type === 'brush' && mask.slice(1).every(({ op }) => op === 'intersect'))
      return { at: 0 }
    for (let at = mask.length - 1; at >= 0 && takes(mask[at]) === remove; at--) {
      if (mask[at].op === 'intersect') break
      if (mask[at].type === 'brush') return { at }
    }
  } else {
    const at = mask.map((part) => part.type === type && takes(part) === remove).lastIndexOf(true)
    if (at >= 0) return { at }
  }
  const rest = mask.length > 1 && isUnused(mask.at(-1)) ? mask.slice(0, -1) : mask
  if (rest.length >= MAX_MASK_PARTS) return null
  // An object has to be found first.
  if (type === 'image') return { mask: rest }
  return { mask: withNewPart(rest, { ...createMaskPart(type), op: remove ? 'subtract' : 'add' }) }
}

/**
 * Covers what the mask leaves out. Every part takes its place in the opposite sum: not
 * (a or b) is (not a) and (not b). Only where the soft edges of two parts lie on each other,
 * the renderer computes a slightly other strength.
 */
export function invertMask(mask: MaskPart[]): MaskPart[] {
  // Without any part, everything is covered.
  if (!mask.length) return emptyMask()
  return mask.map((part, at) => {
    const op = part.op ?? 'add'
    // The first part begins with nothing if it adds, and otherwise with the whole photo.
    if (!at) return { ...part, op: 'add', invert: op === 'subtract' ? part.invert : !part.invert }
    if (op === 'subtract') return { ...part, op: 'add' }
    return { ...part, op: op === 'add' ? 'intersect' : 'add', invert: !part.invert }
  })
}

/**
 * Whether a brush that should cover more has to erase in this part, because the part takes
 * something away.
 */
export const isReversed = (part: MaskPart) => (part.op === 'subtract') !== Boolean(part.invert)
