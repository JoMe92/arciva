import { beforeAll, describe, expect, it, vi } from 'vitest'
import { clippedParts, countTones, highestTone, tonePath } from '../photoTones'

const image = (...pixels: number[][]) =>
  ({
    data: Uint8ClampedArray.from(pixels.flatMap((pixel) => [...pixel, 255])),
    width: pixels.length,
    height: 1,
  }) as ImageData

describe('tones of a photo', () => {
  beforeAll(() => {
    // jsdom has none.
    vi.stubGlobal(
      'ImageData',
      class {
        data: Uint8ClampedArray
        constructor(
          public width: number,
          public height: number
        ) {
          this.data = new Uint8ClampedArray(width * height * 4)
        }
      }
    )
  })

  const photo = image([255, 200, 10], [0, 1, 0], [0, 0, 180], [90, 90, 90])

  it('counts lost highlights in any channel, and shadows only in all of them', () => {
    const tones = countTones(photo)
    expect(tones.highlights).toBe(0.25)
    expect(tones.shadows).toBe(0.25)
    expect(tones.red[90]).toBe(1)
    expect(tones.red[0]).toBe(2)
  })

  it('marks only these places', () => {
    const { data } = clippedParts(photo)
    expect([0, 1, 2, 3].map((pixel) => data[pixel * 4 + 3])).toEqual([255, 255, 0, 0])
    expect(data[0]).toBeGreaterThan(data[2])
    expect(data[6]).toBeGreaterThan(data[4])
  })

  it('does not let a white sky flatten the curve', () => {
    const tones = countTones(image(...Array(50).fill([255, 255, 255]), [100, 100, 100]))
    expect(highestTone(tones)).toBe(1)
    const path = tonePath(tones.red, 1)
    expect(path).toContain('L256.0 0.0')
    expect(path).not.toMatch(/ -\d/)
  })

  it('knows a photo without pixels', () => {
    expect(countTones(image())).toMatchObject({ highlights: 0, shadows: 0 })
  })
})
