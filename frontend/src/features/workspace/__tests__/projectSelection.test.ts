import { expect, it } from 'vitest'
import { describeSelection } from '../projectSelection'
import type { Photo } from '../types'

const photo = (id: string, values: Partial<Photo>) =>
  ({ id, name: id + '.jpg', type: 'JPEG', ...values }) as Photo

it('distinguishes the origin of a photo from its availability on the server', () => {
  const local = photo('local', { source: 'phone', onPhone: true })
  const uploaded = photo('uploaded', { source: 'phone' })
  const unknown = photo('unknown', {
    source: 'unknown',
    stack: { coverId: 'unknown', count: 2, open: false, top: true },
  })
  expect(describeSelection([local, uploaded])).toMatchObject({
    hasLocal: true,
    allFromPhone: true,
    serverIds: ['uploaded'],
    firstServerName: 'uploaded.jpg',
  })
  expect(describeSelection([local, uploaded, unknown])).toEqual({
    serverIds: ['uploaded', 'unknown'],
    firstServerName: 'uploaded.jpg',
    hasLocal: true,
    allFromPhone: false,
    hasUnknownSource: true,
    onlyVideos: false,
    hasStack: true,
  })
})

it('keeps video and empty selections out of still picture tools', () => {
  const video = photo('film', { type: 'VIDEO' })
  expect(describeSelection([video])).toMatchObject({ onlyVideos: true, hasLocal: false })
  expect(describeSelection([video, photo('still', {})]).onlyVideos).toBe(false)
  expect(describeSelection([])).toMatchObject({
    serverIds: [],
    allFromPhone: false,
    hasStack: false,
    onlyVideos: true,
  })
})
