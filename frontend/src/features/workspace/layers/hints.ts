import { createMaskPart } from './layerState'
import type { MaskPart } from './types'
import { isWaiting, nextStepOf } from './templates'
import type { LocalEdits } from './useLocalEdits'
import { t } from '../../../shared/i18n'

/**
 * What to do on the photo, until it has been done once. The panel says nothing of its own
 * meanwhile, so that one tool has one sentence.
 */
export function hintOf({
  layer,
  tool,
  erase,
  part,
  limit,
}: Pick<LocalEdits, 'layer' | 'tool' | 'erase' | 'part' | 'limit'>): string | null {
  if (limit) return limit
  // A template says it in its own words.
  const waits =
    tool?.type === 'place' ||
    (tool?.type === 'object' && tool.first) ||
    (part?.type === 'brush' && !erase)
  const next = waits && layer && isWaiting(layer.mask) ? nextStepOf(layer.preset) : null
  if (next) return next
  if (tool?.type === 'place')
    return tool.shape === 'linear'
      ? t('Drag over the photo. It is strongest where you begin.')
      : t('Drag from the middle of the place outwards.')
  if (tool?.type === 'object') {
    if (tool.op === 'intersect') return t('Tap the object to which the layer is limited.')
    if (tool.op && !tool.first) return t('Tap what is to be added or taken away.')
    return tool.background
      ? t('Tap the object. Everything around it gets edited.')
      : t('Tap the object that you want to edit.')
  }
  if (part?.type === 'brush')
    return part.strokes.length
      ? null
      : erase
        ? t('Paint over what is not to be edited.')
        : t('Paint over what you want to edit.')
  // An object is there already.
  if (!part || part.type === 'image') return null
  if (part.type === 'luma')
    // One in the mask is seen on the photo.
    return tool?.type === 'mask' && part === tool.draft
      ? t('Choose the brightness with “From” and “To”.')
      : null
  const { op, invert, ...rest } = part
  if (JSON.stringify(rest) !== JSON.stringify(createMaskPart(part.type))) return null
  return part.type === 'color'
    ? t('Tap the color that you want to edit.')
    : part.type === 'linear'
      ? t('Drag the points to place the gradient.')
      : t('Drag the points to place the circle.')
}
