/** How much stronger differences in brightness become. */
const STRENGTH = 14

/** The mean of the squares around each pixel. The time does not depend on `radius`. */
function blurred(light: Float32Array, width: number, height: number, radius: number): Float32Array {
  const sums = new Float64Array((width + 1) * (height + 1))
  for (let y = 0; y < height; y++) {
    let row = 0
    for (let x = 0; x < width; x++) {
      row += light[y * width + x]
      sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1] + row
    }
  }
  const result = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const [top, bottom] = [Math.max(0, y - radius), Math.min(height, y + radius + 1)]
    for (let x = 0; x < width; x++) {
      const [left, right] = [Math.max(0, x - radius), Math.min(width, x + radius + 1)]
      const sum =
        sums[bottom * (width + 1) + right] -
        sums[top * (width + 1) + right] -
        sums[bottom * (width + 1) + left] +
        sums[top * (width + 1) + left]
      result[y * width + x] = sum / ((bottom - top) * (right - left))
    }
  }
  return result
}

/**
 * The photo in gray, without its large bright and dark areas and with a lot of contrast.
 * Dust that is hardly seen in the photo is a dark spot in it.
 */
export function faintSpots({ data, width, height }: ImageData): ImageData {
  const light = new Float32Array(width * height)
  for (let at = 0; at < light.length; at++)
    light[at] = 0.3 * data[at * 4] + 0.59 * data[at * 4 + 1] + 0.11 * data[at * 4 + 2]
  const long = Math.max(width, height)
  // Less noise, which would become as strong as the dust.
  const detail = blurred(light, width, height, Math.max(1, Math.round(long / 600)))
  const area = blurred(light, width, height, Math.max(3, Math.round(long / 45)))
  const result = new ImageData(width, height)
  const pixels = result.data
  for (let at = 0; at < light.length; at++) {
    const value = 150 + STRENGTH * (detail[at] - area[at])
    pixels[at * 4] = value
    pixels[at * 4 + 1] = value
    pixels[at * 4 + 2] = value
    pixels[at * 4 + 3] = 255
  }
  return result
}
