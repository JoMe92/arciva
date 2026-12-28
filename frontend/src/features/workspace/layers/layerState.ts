import type { BrushMask, Layer, MaskPart, MaskType, Stroke } from './types'
import { t } from '../../../shared/i18n'

/** The renderer and the server have the same limit. */
export const MAX_LAYERS = 16
export const MAX_MASK_PARTS = 20
/** In one area. */
export const MAX_STROKES = 500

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
export const isDrawn = (layer: Layer) =>
  layer.mask.some((part) => part.type === 'brush' || part.type === 'image')

/** Layers of another photo, or of a look, together with those that belong to this one. */
export const combineLayers = (from: Layer[], own: Layer[]): Layer[] =>
  [...from.filter((layer) => !isDrawn(layer)), ...own.filter(isDrawn)].slice(-MAX_LAYERS)

export const newId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')

/** `Sky`, or `Sky 2` if there is one already. After `Sky 2` comes `Sky 3`. */
export function freeName(name: string, layers: Layer[]): string {
  const taken = new Set(layers.map((layer) => layer.name))
  const [, base, last] = /^(.*\S) (\d{1,3})$/.exec(name) ?? [null, name, '1']
  let result = name
  for (let number = Number(last) + 1; taken.has(result); number++) result = `${base} ${number}`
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

/** A brush on top that has painted nothing yet, and only waits. */
const isUnused = (part: MaskPart | undefined) =>
  part?.type === 'brush' && !part.strokes.length && !part.invert

const takesAway = ({ op }: MaskPart) => op === 'subtract'

/**
 * The part with which a tool goes on, or the place for a new one. Null if there is no room for
 * it. The brush has its own way, see `paintMask`.
 */
export function partFor(
  mask: MaskPart[],
  type: Exclude<MaskType, 'brush'>,
  remove: boolean
): { at: number; isNew: boolean } | null {
  const at = mask.map((part) => part.type === type && takesAway(part) === remove).lastIndexOf(true)
  return at >= 0 ? { at, isNew: false } : placeForPart(mask)
}

/** Where a new part goes. An empty brush makes room for it. */
export function placeForPart(mask: MaskPart[]): { at: number; isNew: true } | null {
  const at = isUnused(mask.at(-1)) ? mask.length - 1 : mask.length
  return at < MAX_MASK_PARTS ? { at, isNew: true } : null
}

/**
 * The part of a tool. One that was only tried is a draft: it is in no mask, and nothing of it is
 * left when the tool ends.
 */
export function partOfTool(
  mask: MaskPart[] | undefined,
  tool: { part: number; draft?: MaskPart }
): MaskPart | undefined {
  const part = mask?.[tool.part]
  return tool.draft && part?.type !== tool.draft.type ? tool.draft : part
}

/** Changes a part, or adds it once it is used for the first time. */
export function withPartAt(mask: MaskPart[], at: number, part: MaskPart): MaskPart[] {
  const old = mask[at]
  return old && (old.type === part.type || isUnused(old))
    ? mask.map((entry, index) => (index === at ? part : entry))
    : [...mask, part]
}

const hasRoom = (part: BrushMask) => part.strokes.length < MAX_STROKES
const isBrush = (part: MaskPart | undefined): part is BrushMask => part?.type === 'brush'

/**
 * Paints over the whole mask, whatever it was made of: afterwards more of the photo is covered,
 * or less. `mask` is null if it has no room for that.
 *
 * What only the brush has made keeps all strokes in one area, in their order. Over other areas,
 * one takes away and one adds. Each stroke goes into both, and does the opposite in the other
 * one, which has the same result as painting on what is there. So changing between both needs no
 * further area.
 *
 * `chosen` is an area that limits the others. It gets the strokes itself.
 */
export function paintMask(
  mask: MaskPart[],
  stroke: Stroke,
  remove: boolean,
  chosen?: { at: number; part: MaskPart | undefined }
): { mask: MaskPart[]; at: number } | null {
  const add = (part: BrushMask, erase: boolean): BrushMask => ({
    ...part,
    strokes: [...part.strokes, { ...stroke, erase }],
  })
  if (chosen && isBrush(chosen.part) && chosen.part.op === 'intersect' && !chosen.part.invert) {
    if (!hasRoom(chosen.part)) return null
    const next = withPartAt(mask, chosen.at, add(chosen.part, remove))
    return next.length > MAX_MASK_PARTS
      ? null
      : { mask: next, at: Math.min(chosen.at, mask.length) }
  }
  // What only limits the mask goes on doing so.
  let end = mask.length
  while (end > 1 && mask[end - 1].op === 'intersect' && !mask[end - 1].invert) end--
  const limits = mask.slice(end)
  const head = mask.slice(0, end)
  const [only] = head
  if (head.length === 1 && isBrush(only) && hasRoom(only))
    return { mask: [add(only, remove !== isReversed(only)), ...limits], at: 0 }

  const last = head.at(-1)
  const adds = isBrush(last) && (last.op ?? 'add') === 'add' && !last.invert ? last : null
  const below = head.at(adds ? -2 : -1)
  const takes =
    isBrush(below) && (below.op === 'intersect' ? below.invert : takesAway(below) && !below.invert)
      ? (below as BrushMask)
      : null
  // A full pair stays as it is, and another one follows.
  const goesOn = (!adds || hasRoom(adds)) && (!takes || hasRoom(takes))
  const [oldTakes, oldAdds] = goesOn ? [takes, adds] : [null, null]
  const base = head.slice(0, head.length - (oldTakes ? 1 : 0) - (oldAdds ? 1 : 0))
  const empty: BrushMask = { type: 'brush', strokes: [] }
  const newTakes = remove
    ? add(oldTakes ?? { ...empty, op: 'subtract' }, false)
    : oldTakes && add(oldTakes, true)
  const newAdds = remove
    ? oldAdds && add(oldAdds, true)
    : add(oldAdds ?? { ...empty, op: 'add' }, false)
  const next = [...base, ...(newTakes ? [newTakes] : []), ...(newAdds ? [newAdds] : []), ...limits]
  if (next.length > MAX_MASK_PARTS) return null
  return { mask: next, at: base.length + (!remove && newTakes ? 1 : 0) }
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
