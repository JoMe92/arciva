import type { Layer, MaskPart, MaskType } from './types'
import { t } from '../../../shared/i18n'

/** The renderer and the server have the same limit. */
export const MAX_LAYERS = 16
export const MAX_MASK_PARTS = 20

export const MASK_NAMES: Record<MaskType, string> = {
  linear: t('Linear gradient'),
  radial: t('Radial gradient'),
  brush: t('Brush'),
  image: t('Object'),
  luma: t('Brightness'),
  color: t('Color'),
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
