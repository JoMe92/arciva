import { beforeAll, describe, expect, it, vi } from 'vitest'
import { faintSpots } from '../faintSpots'

describe('faintSpots', () => {
  const [width, height] = [400, 300]
  let photo: ImageData
  let shown: ImageData
  const at = (x: number, y: number) => shown.data[(y * width + x) * 4]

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
    // A sky that gets a lot brighter to the right, with a spot that is only 3 of 255 darker.
    photo = new ImageData(width, height)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const light = 100 + x / 4 - (Math.hypot(x - 200, y - 150) < 4 ? 3 : 0)
        photo.data.set([light, light, light, 255], (y * width + x) * 4)
      }
    shown = faintSpots(photo)
  })

  it('makes a spot clear that is hardly seen', () => {
    expect(at(100, 150) - at(200, 150)).toBeGreaterThan(15)
  })

  it('shows a slope as even', () => {
    expect(Math.abs(at(50, 50) - at(350, 250))).toBeLessThan(8)
  })

  it('leaves the photo as it is', () => {
    expect(photo.data[(150 * width + 200) * 4]).toBe(147)
  })
})
