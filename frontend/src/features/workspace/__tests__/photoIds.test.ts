import { expect, it } from 'vitest'
import { followKey, followList, followSet } from '../photoIds'
import type { Photo } from '../types'

const photo = (id: string, more: Partial<Photo> = {}) =>
  ({ id, thumbSrc: `/_phone/library/${id}?size=256`, ...more }) as Photo

it('gives a photo its new ID, also in its addresses and in its pair', () => {
  const [raw, jpeg] = followList(
    [photo('id-1', { pairedAssetId: 'id-2' }), photo('id-2')],
    'id-2',
    'id-3'
  )
  expect(raw.pairedAssetId).toBe('id-3')
  expect(jpeg).toMatchObject({ id: 'id-3', thumbSrc: '/_phone/library/id-3?size=256' })
})

it('moves all grid sizes to the new ID even before the tile has been shown', () => {
  const gridImages = {
    thumb_url: '/local-id/s',
    medium_url: '/local-id/m',
    grid_url: '/local-id/l',
    width: 4000,
    height: 6000,
  }
  const [moved] = followList([photo('local-id', { gridImages })], 'local-id', 'server-id')
  expect(moved.gridImages).toEqual({
    ...gridImages,
    thumb_url: '/server-id/s',
    medium_url: '/server-id/m',
    grid_url: '/server-id/l',
  })
  expect(gridImages.grid_url).toBe('/local-id/l')
})

it('leaves one photo if the server had the file already', () => {
  expect(followList([photo('a'), photo('b')], 'a', 'b').map(({ id }) => id)).toEqual(['b'])
})

it('does not touch what is about other photos', () => {
  const photos = [photo('a')]
  const ids = new Set(['a'])
  const states = { a: 1 }
  expect(followList(photos, 'x', 'y')).toBe(photos)
  expect(followSet(ids, 'x', 'y')).toBe(ids)
  expect(followKey(states, 'x', 'y')).toBe(states)
  expect([...followSet(ids, 'a', 'b')]).toEqual(['b'])
  expect(followKey(states, 'a', 'b')).toEqual({ b: 1 })
})
