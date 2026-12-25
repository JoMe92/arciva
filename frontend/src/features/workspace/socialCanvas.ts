import { t } from '../../shared/i18n'
export interface AspectRatioTemplate {
  id: string
  label: string
  /** Width / height. */
  ratio: number
  description: string
}

export const SOCIAL_TEMPLATES: AspectRatioTemplate[] = [
  { id: 'ig_portrait', label: t('Portrait'), ratio: 4 / 5, description: '4:5' },
  { id: 'tall', label: t('Tall'), ratio: 3 / 4, description: '3:4' },
  { id: 'square', label: t('Square'), ratio: 1 / 1, description: '1:1' },
  { id: 'landscape', label: t('Wide'), ratio: 1.91 / 1, description: '1.91:1' },
  { id: 'story', label: t('Story'), ratio: 9 / 16, description: '9:16' },
]

export interface Dimensions {
  width: number
  height: number
}
export interface Place extends Dimensions {
  x: number
  y: number
}

/** More photos in one image are too small on a phone. */
export const MAX_COLLAGE = 9
/** Twice what the platforms show. */
const COLLAGE_WIDTH = 2160

export const collageSize = (ratio: number): Dimensions => ({
  width: COLLAGE_WIDTH,
  height: Math.round(COLLAGE_WIDTH / ratio),
})

/**
 * The smallest image of this ratio that shows the whole photo without shrinking it.
 * `border` is a fraction of the short side of the image.
 */
export function calculateCanvasDimensions(
  photo: Dimensions,
  ratio: number,
  border = 0
): Dimensions {
  const both = 2 * border * Math.min(ratio, 1)
  const height = Math.max(photo.width / (ratio - both), photo.height / (1 - both))
  return { width: Math.round(height * ratio), height: Math.round(height) }
}

/** The largest image of this ratio that the photo fills without being enlarged. */
export function filledCanvasDimensions(photo: Dimensions, ratio: number, border = 0): Dimensions {
  const both = 2 * border * Math.min(ratio, 1)
  const height = Math.min(photo.width / (ratio - both), photo.height / (1 - both))
  return { width: Math.round(height * ratio), height: Math.round(height) }
}

/** Where one photo is, inside of the border. */
export function framedPlace({ width, height }: Dimensions, border: number): Place {
  const edge = Math.min(width, height) * border
  return { x: edge, y: edge, width: width - 2 * edge, height: height - 2 * edge }
}

/** The part of a place that a photo of this ratio covers, if all of it is shown. */
const shown = (place: Dimensions, ratio: number) => {
  const width = Math.min(place.width, place.height * ratio)
  return { width, height: width / ratio }
}

/**
 * Places for photos with these ratios, in rows of the same height. It uses the number
 * of rows that leaves the photos largest. The upper rows have one photo more if needed.
 * `space` between them is a fraction of the short side, like `border`.
 */
export function collagePlaces(
  ratios: number[],
  size: Dimensions,
  border: number,
  space = border / 2
): Place[] {
  const inner = framedPlace(size, border)
  const gap = Math.min(size.width, size.height) * space
  let best: Place[] = []
  let largest = -1
  for (let rows = 1; rows <= ratios.length; rows += 1) {
    const height = (inner.height - (rows - 1) * gap) / rows
    const places: Place[] = []
    for (let row = 0; row < rows; row += 1) {
      const count = Math.floor(ratios.length / rows) + (row < ratios.length % rows ? 1 : 0)
      const width = (inner.width - (count - 1) * gap) / count
      for (let column = 0; column < count; column += 1) {
        places.push({
          x: inner.x + column * (width + gap),
          y: inner.y + row * (height + gap),
          width,
          height,
        })
      }
    }
    const area = places.reduce((sum, place, index) => {
      const photo = shown(place, ratios[index])
      return sum + photo.width * photo.height
    }, 0)
    if (area > largest) {
      largest = area
      best = places
    }
  }
  return best
}

/** How much of a photo is cut off, as fractions of its size. One of them is always 0. */
export function cutOff(photo: Dimensions, place: Dimensions): { x: number; y: number } {
  const part = shown(photo, place.width / place.height)
  return { x: 1 - part.width / photo.width, y: 1 - part.height / photo.height }
}

/**
 * Draws each photo in the middle of its place. If it fills the place, `section` is the
 * part that is kept: 0 for the left or upper edge, 1 for the right or lower one.
 */
export function drawPhotos(
  canvas: HTMLCanvasElement,
  size: Dimensions,
  background: string,
  photos: { source: ImageBitmap; place: Place; section?: number }[],
  fill = false
): void {
  const context = canvas.getContext('2d')
  if (!context) throw new Error(t('Could not get canvas context'))
  canvas.width = size.width
  canvas.height = size.height
  context.fillStyle = background
  context.fillRect(0, 0, size.width, size.height)
  context.imageSmoothingQuality = 'high'
  for (const { source, place, section = 0.5 } of photos) {
    if (fill) {
      const part = shown(source, place.width / place.height)
      context.drawImage(
        source,
        (source.width - part.width) * section,
        (source.height - part.height) * section,
        part.width,
        part.height,
        place.x,
        place.y,
        place.width,
        place.height
      )
    } else {
      const { width, height } = shown(place, source.width / source.height)
      context.drawImage(
        source,
        place.x + (place.width - width) / 2,
        place.y + (place.height - height) / 2,
        width,
        height
      )
    }
  }
}
