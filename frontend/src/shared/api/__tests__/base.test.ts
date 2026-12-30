import { expect, it } from 'vitest'
import { API_BASE, withBase } from '../base'

it('resolves root and relative image paths without altering other origins or local phone URLs', () => {
  expect(withBase('/v1/assets/p?v=2')).toBe(API_BASE + '/v1/assets/p?v=2')
  expect(withBase('v1/assets/p')).toBe(API_BASE + '/v1/assets/p')
  for (const url of ['https://example.test/a', 'HTTP://localhost/b', 'arciva://phone/photo'])
    expect(withBase(url)).toBe(url)
  expect(withBase('')).toBeNull()
  expect(withBase(null)).toBeNull()
})
