import { describe, expect, it, vi } from 'vitest'
import {
  calculateCanvasDimensions,
  collagePlaces,
  collageSize,
  cutOff,
  drawPhotos,
  filledCanvasDimensions,
  framedPlace,
  SOCIAL_TEMPLATES,
} from '../socialCanvas'

const rowsOf = (count: number, ratio: number, photo = 1.5) => {
  const places = collagePlaces(Array(count).fill(photo), collageSize(ratio), 0.04)
  return [...new Set(places.map(({ y }) => y))].map(
    (y) => places.filter((place) => place.y === y).length
  )
}

describe('calculateCanvasDimensions', () => {
  it.each([
    [{ width: 100, height: 50 }, 1, { width: 100, height: 100 }],
    [{ width: 50, height: 100 }, 1, { width: 100, height: 100 }],
    [{ width: 100, height: 100 }, 1, { width: 100, height: 100 }],
    [{ width: 1000, height: 800 }, 4 / 5, { width: 1000, height: 1250 }],
  ])('puts %o into the ratio %s', (photo, ratio, expected) => {
    expect(calculateCanvasDimensions(photo, ratio)).toEqual(expected)
  })

  it('keeps the size of the photo inside of a border', () => {
    for (const { ratio } of SOCIAL_TEMPLATES) {
      for (const photo of [
        { width: 2000, height: 1000 },
        { width: 1000, height: 2000 },
      ]) {
        const size = calculateCanvasDimensions(photo, ratio, 0.1)
        expect(size.width / size.height).toBeCloseTo(ratio, 2)
        const place = framedPlace(size, 0.1)
        expect(Math.min(place.width / photo.width, place.height / photo.height)).toBeCloseTo(1, 2)
      }
    }
  })
})

describe('collagePlaces', () => {
  it('chooses the rows that leave the photos largest', () => {
    expect(rowsOf(2, 9 / 16)).toEqual([1, 1])
    expect(rowsOf(2, 1.91, 2 / 3)).toEqual([2])
    expect(rowsOf(4, 1)).toEqual([2, 2])
    expect(rowsOf(5, 1, 1)).toEqual([3, 2])
  })

  it('stays inside of the border and never overlaps', () => {
    for (let count = 1; count <= 9; count += 1) {
      const size = collageSize(4 / 5)
      const places = collagePlaces(Array(count).fill(1.5), size, 0.05)
      expect(places).toHaveLength(count)
      const edge = size.width * 0.05 - 0.001
      places.forEach((a, index) => {
        expect(Math.min(a.x, a.y)).toBeGreaterThanOrEqual(edge)
        expect(a.x + a.width).toBeLessThanOrEqual(size.width - edge)
        expect(a.y + a.height).toBeLessThanOrEqual(size.height - edge)
        for (const b of places.slice(index + 1)) {
          expect(a.x + a.width <= b.x || a.y + a.height <= b.y).toBe(true)
        }
      })
    }
  })
})

describe('drawPhotos', () => {
  const draw = (fill: boolean, section?: number) => {
    const canvas = document.createElement('canvas')
    const context = { fillStyle: '', fillRect: vi.fn(), drawImage: vi.fn() }
    vi.spyOn(canvas, 'getContext').mockReturnValue(context as unknown as null)
    const source = { width: 100, height: 50 } as ImageBitmap
    const size = { width: 100, height: 100 }
    drawPhotos(canvas, size, '#123456', [{ source, place: { x: 0, y: 0, ...size }, section }], fill)
    expect(canvas).toMatchObject(size)
    expect(context.fillStyle).toBe('#123456')
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 100, 100)
    return context.drawImage.mock.calls[0].slice(1)
  }

  it('shows the whole photo in the middle', () => {
    expect(draw(false)).toEqual([0, 25, 100, 50])
  })

  it('cuts off the edges to fill the place', () => {
    expect(draw(true)).toEqual([25, 0, 50, 50, 0, 0, 100, 100])
    expect(draw(true, 0).slice(0, 4)).toEqual([0, 0, 50, 50])
    expect(draw(true, 1).slice(0, 4)).toEqual([50, 0, 50, 50])
  })
})

describe('filling the format', () => {
  it('never enlarges the photo', () => {
    expect(filledCanvasDimensions({ width: 1500, height: 1000 }, 4 / 5)).toEqual({
      width: 800,
      height: 1000,
    })
    for (const { ratio } of SOCIAL_TEMPLATES) {
      for (const photo of [
        { width: 2000, height: 1000 },
        { width: 1000, height: 2000 },
      ]) {
        const place = framedPlace(filledCanvasDimensions(photo, ratio, 0.1), 0.1)
        expect(Math.max(place.width / photo.width, place.height / photo.height)).toBeCloseTo(1, 2)
      }
    }
  })

  it('knows how much is cut off, and only on one side', () => {
    const cut = cutOff({ width: 1500, height: 1000 }, { width: 800, height: 1000 })
    expect(cut.x).toBeCloseTo(7 / 15)
    expect(cut.y).toBe(0)
  })
})
