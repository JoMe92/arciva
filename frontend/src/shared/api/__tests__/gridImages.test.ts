import { describe, expect, it } from 'vitest'
import { gridSizes, gridSrcSet } from '../gridImages'

describe('gridSrcSet', () => {
  it('offers every size that exists', () => {
    expect(gridSrcSet({ thumb_url: '/s', medium_url: '/m', grid_url: '/l' })).toMatch(
      /\/s 256w, .*\/m 512w, .*\/l 1024w$/
    )
    expect(gridSrcSet({ thumb_url: '/s', medium_url: null, grid_url: '/l' })).toMatch(
      /\/s 256w, .*\/l 1024w$/
    )
  })

  it('is not needed for a single size', () => {
    expect(gridSrcSet({ thumb_url: '/s' })).toBeUndefined()
  })
})

const files = { thumb_url: '/s', medium_url: '/m', grid_url: '/l' }

it('uses the rounded width of upright derivatives and never enlarges a small photo', () => {
  expect(gridSrcSet({ ...files, width: 2000, height: 3000 })).toMatch(
    /\/s 171w, .*\/m 341w, .*\/l 683w$/
  )
  expect(gridSrcSet({ ...files, width: 400, height: 300 })).toMatch(/\/s 256w, .*\/m 400w$/)
  expect(gridSrcSet({ ...files, width: 150, height: 200 })).toBeUndefined()
})

describe('gridSizes', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([1, 1.5, 2, 3])(
    'allows for the part of the picture outside the tile at %sx',
    (density) => {
      vi.stubGlobal('devicePixelRatio', density)
      expect(gridSizes(100, 100, 0.75, 'contain')).toBe('75px')
      expect(gridSizes(100, 100, 0.75, 'cover')).toBe('100px')
      expect(gridSizes(100, 100, 1.5, 'cover')).toBe('150px')
      expect(gridSizes(120, 80, 1.5, 'cover')).toBe('120px')
    }
  )

  it('keeps the explicit tolerance at the medium size on a phone', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    expect(parseFloat(gridSizes(190, 190, 1, 'cover')) * 3).toBeCloseTo(512)
    expect(parseFloat(gridSizes(100, 100, 0.5, 'cover')) * 3).toBeCloseTo(256)
    expect(gridSizes(201, 201, 1, 'cover')).toBe('201px')
    expect(gridSizes(90, 90, 1, 'cover')).toBe('90px')
  })
})
