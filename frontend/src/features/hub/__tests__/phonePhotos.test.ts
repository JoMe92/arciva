import { expect, it } from 'vitest'
import type { PhonePhoto } from '../../../shared/phone'
import type { HubTile } from '../types'
import { phoneTile, withPhonePhotos } from '../phonePhotos'

const at = (time: string) => Date.parse(`2026-12-24T${time}`)
const phone = (id: string, time: string, type = 'image/jpeg'): PhonePhoto => ({
  id,
  name: `${id}.jpg`,
  type,
  taken: at(time),
  size: 1,
})
const server = (id: string, time: string): HubTile => ({
  id,
  assetIds: [id],
  isPaired: false,
  primary: {
    asset_id: id,
    original_filename: id,
    type: 'JPEG',
    // The server calls the time of the camera UTC.
    taken_at: `2026-12-24T${time}Z`,
  },
})
const ids = (tiles: HubTile[]) => tiles.map(({ id }) => id)

const tiles = [server('noon', '12:00:00'), server('ten', '10:00:00')]
const photos = [
  phone('image/3', '13:00:00'),
  phone('image/2', '11:00:00'),
  phone('video/1', '09:00:00'),
]

it('puts photos of the phone between those of the server', () => {
  expect(ids(withPhonePhotos(tiles, photos, true))).toEqual([
    'phone-image/3',
    'noon',
    'phone-image/2',
    'ten',
    'phone-video/1',
  ])
})

it('waits for older photos of the server', () => {
  expect(ids(withPhonePhotos(tiles, photos, false))).toEqual([
    'phone-image/3',
    'noon',
    'phone-image/2',
    'ten',
  ])
  expect(withPhonePhotos([], photos, false)).toEqual([])
  expect(ids(withPhonePhotos([], photos, true))).toHaveLength(3)
  expect(withPhonePhotos(tiles, [], true)).toBe(tiles)
})

it('knows what the server cannot do with them', () => {
  const tile = phoneTile(phone('image/7', '11:00:00', 'image/x-adobe-dng'))
  expect(tile).toMatchObject({ assetIds: [], primary: { type: 'RAW' } })
  expect(tile.primary.thumb_url).toContain('/_phone/image/7?size=512')
  expect(phoneTile(photos[2]).primary.type).toBe('JPEG')
  expect(phoneTile(phone('video/1', '11:00:00', 'video/mp4')).primary.type).toBe('VIDEO')
})
