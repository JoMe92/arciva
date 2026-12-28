import { afterEach, describe, expect, it, vi } from 'vitest'
import { boxOfPart, exactRatio, onPixel, snappedZoom } from '../photoPixels'

afterEach(() => vi.unstubAllGlobals())
const isWhole = (value: number) => Math.abs(value - Math.round(value)) < 1e-6

describe('one pixel of the photo on one pixel of the screen', () => {
  it.each([1, 1.5, 2, 2.625])('puts a part on whole pixels (%s per point)', (density) => {
    vi.stubGlobal('devicePixelRatio', density)
    const origin = { x: 271.3, y: 144.7 }
    const photo = { left: -812.21, top: -400.4, width: 3840 / density, height: 2560 / density }
    const part = { x: 960 / 3840, y: 640 / 2560, width: 0.25, height: 0.25 }
    const box = boxOfPart({ ...part, pixels: { width: 960, height: 640 } }, photo, origin)
    expect(isWhole((box.left + origin.x) * density)).toBe(true)
    expect(isWhole((box.top + origin.y) * density)).toBe(true)
    expect(box.width * density).toBeCloseTo(960)
    expect(box.height * density).toBeCloseTo(640)
    expect(box.imageRendering).toBe('pixelated')
    expect(Math.abs(box.left - (photo.left + photo.width / 4)) * density).toBeLessThan(0.51)
  })

  it('stretches a part of another zoom to its place', () => {
    const photo = { left: 0, top: 0, width: 1000, height: 500 }
    const part = { x: 0, y: 0, width: 0.5, height: 0.5, pixels: { width: 960, height: 480 } }
    expect(boxOfPart(part, photo, { x: 0, y: 0 })).toEqual({
      left: 0,
      top: 0,
      width: 500,
      height: 250,
    })
  })

  it('makes a zoom exact that is shown as 100 %, and takes the shape of the photo', () => {
    expect(snappedZoom(4.597, 4.6)).toBe(4.6)
    expect(snappedZoom(4.5, 4.6)).toBe(4.5)
    expect(snappedZoom(3, null)).toBe(3)
    expect(exactRatio(2048 / 1366, { width: 3840, height: 2560 })).toBe(1.5)
    expect(exactRatio(1, { width: 3840, height: 2560 })).toBe(1)
    expect(onPixel(3.4, 0.3)).toBeCloseTo(3.7)
  })
})
