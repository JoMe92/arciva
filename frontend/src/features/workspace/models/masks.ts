/** Masks with one byte for each pixel. */

/** Another size, or only a part, in between the values of the original. */
export function resample(
  mask: Uint8Array,
  [fromWidth, fromHeight]: [number, number],
  [width, height]: [number, number],
  [left, top, partWidth, partHeight]: [number, number, number, number] = [0, 0, 1, 1]
): Uint8Array {
  const result = new Uint8Array(width * height)
  const place = (at: number, count: number, start: number, length: number, size: number) => {
    const value = (start + ((at + 0.5) / count) * length) * size - 0.5
    const inside = Math.max(0, Math.min(size - 1, value))
    const first = Math.min(Math.floor(inside), Math.max(0, size - 2))
    return [first, Math.min(size - 1, first + 1), inside - first]
  }
  const columns = Array.from({ length: width }, (_, x) =>
    place(x, width, left, partWidth, fromWidth)
  )
  for (let y = 0; y < height; y++) {
    const [y0, y1, dy] = place(y, height, top, partHeight, fromHeight)
    for (let x = 0; x < width; x++) {
      const [x0, x1, dx] = columns[x]
      const upper = mask[y0 * fromWidth + x0] * (1 - dx) + mask[y0 * fromWidth + x1] * dx
      const lower = mask[y1 * fromWidth + x0] * (1 - dx) + mask[y1 * fromWidth + x1] * dx
      result[y * width + x] = upper * (1 - dy) + lower * dy + 0.5
    }
  }
  return result
}

/** From how sure the model is to how much of a pixel belongs to the object. */
export const toCoverage = (mask: Uint8Array): Uint8Array =>
  mask.map((value) => 255 / (1 + Math.exp(-(value / 127.5 - 1) * 8)) + 0.5)

/** Applies `combine` to the values up to `radius` away, first in rows, then in columns. */
function around(
  mask: Uint8Array,
  width: number,
  height: number,
  combine: (line: Uint8Array, at: number) => number,
  radius: number
): Uint8Array {
  const pass = (from: Uint8Array, count: number, lines: number, step: number, next: number) => {
    const result = new Uint8Array(from.length)
    const line = new Uint8Array(count + 2 * radius)
    for (let index = 0; index < lines; index++) {
      for (let at = 0; at < line.length; at++) {
        const inside = Math.max(0, Math.min(count - 1, at - radius))
        line[at] = from[index * next + inside * step]
      }
      for (let at = 0; at < count; at++) result[index * next + at * step] = combine(line, at)
    }
    return result
  }
  return pass(pass(mask, width, height, 1, width), height, width, width, 1)
}

/** Makes the bright places larger. */
export const grow = (mask: Uint8Array, width: number, height: number, radius: number) =>
  around(
    mask,
    width,
    height,
    (line, at) => {
      let most = 0
      for (let i = at; i <= at + 2 * radius; i++) if (line[i] > most) most = line[i]
      return most
    },
    radius
  )

export const soften = (mask: Uint8Array, width: number, height: number, radius: number) =>
  around(
    mask,
    width,
    height,
    (line, at) => {
      let sum = 0
      for (let i = at; i <= at + 2 * radius; i++) sum += line[i]
      return sum / (2 * radius + 1) + 0.5
    },
    radius
  )

/** `[left, top, right, bottom]` of the values that are not 0. The ends are not included. */
export function boundsOf(
  mask: Uint8Array,
  width: number,
  height: number
): [number, number, number, number] | null {
  let [left, top, right, bottom] = [width, height, 0, 0]
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      left = Math.min(left, x)
      right = Math.max(right, x + 1)
      top = Math.min(top, y)
      bottom = y + 1
    }
  }
  return right > left ? [left, top, right, bottom] : null
}
