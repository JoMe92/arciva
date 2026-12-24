import { MASK_SIDE, type FoundObject } from '../../../shared/api/editTools'
import { refineMask } from '../worker/client'
import { resample, toCoverage } from './masks'

const areaOf = (mask: Uint8Array) => mask.reduce((sum, value) => sum + (value > 127 ? 1 : 0), 0)

/** The answers from the smallest to the largest, without empty ones. */
export function answersBySize({ masks }: FoundObject): number[] {
  const areas = masks.map(areaOf)
  return [0, 1, 2].filter((index) => areas[index]).sort((a, b) => areas[a] - areas[b])
}

/** The answer that the model likes most, or null if there is nothing. */
export function bestAnswer(found: FoundObject): number | null {
  const answers = answersBySize(found)
  if (!answers.length) return null
  return answers.reduce((a, b) => (found.scores[b] > found.scores[a] ? b : a))
}

/** A mask as large as `image`, whose edges follow those in the image. */
export function exactMask(answer: Uint8Array, image: ImageData): Promise<Uint8Array> {
  const { width, height } = image
  const mask = toCoverage(resample(answer, [MASK_SIDE, MASK_SIDE], [width, height]))
  // As wide as the uncertainty of the answer.
  const radius = Math.max(2, Math.round((1.5 * Math.max(width, height)) / MASK_SIDE))
  return refineMask(image.data, mask, width, height, radius)
}
