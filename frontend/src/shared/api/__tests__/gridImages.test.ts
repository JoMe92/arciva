import { describe, expect, it } from 'vitest'
import { gridImages, gridSizes, gridSrcSet } from '../gridImages'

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

it('keeps only the image inputs and only when two distinct widths are available', () => {
  const item = { ...files, width: 4000, height: 6000, metadata_state: { edits: {} } }
  expect(gridImages(item)).toEqual({ ...files, width: 4000, height: 6000 })
  expect(gridImages({ ...files, width: 2, height: 12000 })).toBeNull()
  expect(gridImages({ ...files, thumb_url: null, width: 400, height: 300 })).toBeNull()
  expect(gridImages({ grid_url: '/l' })).toBeNull()
  expect(gridImages({})).toBeNull()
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

  it('saves data on high-density cropped tiles without shrinking large photos', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    vi.stubGlobal('navigator', { connection: { saveData: true } })
    expect(parseFloat(gridSizes(190, 190, 1.5, 'cover')) * 3).toBeCloseTo(512)
    expect(parseFloat(gridSizes(190, 190, 2 / 3, 'cover')) * 3).toBeCloseTo(341)
    // The medium photo would no longer have 1.5 pixels per CSS pixel.
    expect(gridSizes(280, 280, 1.5, 'cover')).toBe('420px')
    expect(gridSizes(240, 240, 1.5, 'contain')).toBe('240px')
    vi.stubGlobal('navigator', { connection: { saveData: false, effectiveType: '4g' } })
    expect(gridSizes(190, 190, 1.5, 'cover')).toBe('285px')
    expect(gridSizes(190, 190, 2 / 3, 'cover')).toBe('190px')
  })

  it('keeps the explicit tolerance at the medium size on a phone', () => {
    vi.stubGlobal('devicePixelRatio', 3)
    expect(parseFloat(gridSizes(190, 190, 1, 'cover')) * 3).toBeCloseTo(512)
    expect(parseFloat(gridSizes(100, 100, 0.5, 'cover')) * 3).toBeCloseTo(256)
    expect(gridSizes(201, 201, 1, 'cover')).toBe('201px')
    expect(gridSizes(90, 90, 1, 'cover')).toBe('90px')
  })
})
