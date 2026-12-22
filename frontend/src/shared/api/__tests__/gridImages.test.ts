import { describe, expect, it } from 'vitest'
import { gridSrcSet } from '../gridImages'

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
