import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  fetchImageHubAssets,
  type CompactPhotoList,
  type ImageHubAsset,
} from '../../../shared/api/hub'
import * as base64 from '../../../shared/base64'
import { scaleOf } from '../../../shared/dateScale'
import { withChanged } from '../libraryUpdates'
import { isUnknown, knownPhoto, unpackPhotos, useKnownTile, withDetails } from '../lightPhotos'
import {
  groupAssetsByPair,
  photoDate,
  photoDateLabel,
  photosNotInProject,
  withProject,
} from '../utils'

vi.mock('../../../shared/api/hub', () => ({
  fetchImageHubAssets: vi.fn(),
  fetchLibraryChanges: vi.fn(),
}))

const id = (number: number) => `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`
const packed = (data: ArrayBufferView | number[]) => {
  const bytes = Array.isArray(data) ? data : new Uint8Array(data.buffer)
  return btoa(String.fromCharCode(...bytes))
}
const bytesOf = (text: string) =>
  text
    .replace(/-/g, '')
    .match(/../g)!
    .map((pair) => parseInt(pair, 16))

/** Four photos: a JPEG and a RAW photo of a pair, a video, and one without a date. */
const LIST: CompactPhotoList = {
  total: 5,
  count: 4,
  ids: packed([1, 2, 3, 4].flatMap((number) => bytesOf(id(number)))),
  times: packed(new Float64Array([9, 9, 8, 7].map((day) => Date.UTC(2024, 4, day, 10)))),
  kinds: packed([0, 1, 2, 4]),
  paired: packed(new Uint32Array([0, 1])),
  pairs: packed([...bytesOf(id(90)), ...bytesOf(id(90))]),
  members: packed(new Uint32Array([2])),
}
const details = (photo: string): ImageHubAsset => ({
  asset_id: photo,
  original_filename: `${photo}.jpg`,
  type: 'JPEG',
  taken_at: '2024-05-09T10:00:00Z',
})

beforeEach(() => {
  vi.mocked(fetchImageHubAssets)
    .mockReset()
    .mockImplementation(async ({ filters }) => ({
      assets: filters!.ids!.map(details),
      total: filters!.ids!.length,
    }))
})

it('reads what the server packed', async () => {
  const photos = await unpackPhotos(LIST, 'project')
  expect(photos.map((photo) => photo.asset_id)).toEqual([1, 2, 3, 4].map(id))
  expect(photos.map((photo) => photo.type)).toEqual(['JPEG', 'RAW', 'VIDEO', 'JPEG'])
  expect(photos[0].taken_at).toBe('2024-05-09T10:00:00.000Z')
  expect(photos[3].taken_at).toBeNull()
  expect(photos[3].created_at).toBe('2024-05-07T10:00:00.000Z')
  expect(photoDateLabel(photos[0])).toMatch(/2024/)

  const tiles = groupAssetsByPair(photos)
  expect(tiles.map((tile) => tile.assetIds)).toEqual([[id(1), id(2)], [id(3)], [id(4)]])
  expect(photosNotInProject(tiles[1], 'project')).toEqual([])
  expect(photosNotInProject(tiles[2], 'project')).toHaveLength(1)
})

it('keeps photo and pair columns aligned across blocks and a partial last block', async () => {
  const count = 10_001
  const ids = new Uint8Array(count * 16)
  const pairs = new Uint8Array((count - 1) * 16)
  const times = new Float64Array(count)
  const kinds = new Uint8Array(count)
  for (let i = 0; i < count; i++) {
    ids.set(bytesOf(id(i)), i * 16)
    times[i] = Date.UTC(2025, 0, 1) + i
    kinds[i] = i % 2
    if (i) pairs.set(bytesOf(id(count + Math.floor((i - 1) / 2))), (i - 1) * 16)
  }
  const photos = await unpackPhotos(
    {
      count,
      total: count,
      ids: base64.textOf(ids),
      times: base64.textOf(times),
      kinds: base64.textOf(kinds),
      paired: base64.textOf(Uint32Array.from({ length: count - 1 }, (_, i) => i + 1)),
      pairs: base64.textOf(pairs),
      members: base64.textOf(new Uint32Array([0, count - 1])),
    },
    'project'
  )
  expect(photos).toHaveLength(count)
  expect(
    photos.every(
      (photo, i) =>
        photo.asset_id === id(i) &&
        photo.taken_at === new Date(times[i]).toISOString() &&
        photo.type === (i % 2 ? 'RAW' : 'JPEG') &&
        photo.pair_id === (i ? id(count + Math.floor((i - 1) / 2)) : null)
    )
  ).toBe(true)
  expect(photos.filter((photo) => photo.projects).map((photo) => photo.asset_id)).toEqual([
    id(0),
    id(count - 1),
  ])
})

it('accepts unordered positions and uses the last pair for a repeated position', async () => {
  const photos = await unpackPhotos(
    {
      ...LIST,
      paired: packed(new Uint32Array([3, 0, 3])),
      pairs: packed([90, 91, 92].flatMap((number) => bytesOf(id(number)))),
      members: packed(new Uint32Array([2, 0, 2])),
    },
    'project'
  )
  expect(photos.map((photo) => photo.pair_id)).toEqual([id(91), null, null, id(92)])
  expect(photos.map((photo) => Boolean(photo.projects))).toEqual([true, false, true, false])
})

it('counts an import date between two photos of the same day', async () => {
  const photos = await unpackPhotos(LIST)
  expect(scaleOf([photos[0], photos[3], photos[1]], photoDate)).toBe('day')
})

it('asks once for the details of tiles that are shown', async () => {
  const [pair, video] = groupAssetsByPair(await unpackPhotos(LIST))
  const { result, rerender } = renderHook(
    ({ passing }) => [useKnownTile(pair, { passing }), useKnownTile(video, { passing })],
    { initialProps: { passing: true } }
  )
  expect(isUnknown(result.current[0].primary)).toBe(true)
  await act(() => new Promise((resolve) => setTimeout(resolve, 60)))
  expect(fetchImageHubAssets).not.toHaveBeenCalled()

  rerender({ passing: false })
  await waitFor(() => expect(result.current[0].primary.original_filename).toBe(`${id(1)}.jpg`))
  expect(result.current[0].secondary?.original_filename).toBe(`${id(2)}.jpg`)
  expect(result.current[1].primary.original_filename).toBe(`${id(3)}.jpg`)
  expect(result.current[1].assetIds).toEqual([id(3)])
  expect(result.current[1].id).toBe(id(3))
  expect(fetchImageHubAssets).toHaveBeenCalledOnce()
})

it('keeps what is known when photos are added to a project', async () => {
  const photos = await unpackPhotos(LIST)
  await withDetails(photos.slice(0, 1))
  const before = { pageParams: [null], pages: [{ assets: photos, total: 4 }] }
  const project = { id: 'p', title: 'Alps' }
  const [page] = withProject(before, new Set([id(1), id(2)]), project).pages
  expect(knownPhoto(page.assets[0])).toMatchObject({
    original_filename: `${id(1)}.jpg`,
    projects: [{ title: 'Alps' }],
  })
  // The other one asks for its details later, which then have the project.
  expect(page.assets[1]).toBe(photos[1])
})

it('puts a new photo between photos without details', async () => {
  const photos = await unpackPhotos(LIST)
  const before = { pageParams: [null], pages: [{ assets: photos, total: 4 }] }
  const added = { ...details(id(9)), taken_at: '2024-05-08T12:00:00Z' }
  const changed = { ...details(id(3)), taken_at: '2024-05-08T10:00:00Z' }
  const after = withChanged(before, new Set([id(9), id(3)]), [added, changed], { mode: 'all' })
  expect(after.pages[0].assets.map((photo) => photo.asset_id)).toEqual([1, 2, 9, 3, 4].map(id))
  expect(after.pages[0].assets[3]).toBe(changed)
  expect(after.pages[0].total).toBe(5)
})

it('drops an obsolete compact list at the next break in decoding', async () => {
  const controller = new AbortController()
  const decoded = vi.spyOn(base64, 'bytesOf')
  const clock = vi
    .spyOn(performance, 'now')
    .mockReturnValueOnce(0)
    .mockReturnValueOnce(0)
    .mockReturnValue(100)
  try {
    // At least two blocks, with enough time spent on the first to let a filter change run.
    const count = 20_000
    const list = {
      ...LIST,
      count,
      total: count,
      ids: btoa('\0'.repeat(count * 16)),
      times: btoa('\0'.repeat(count * 8)),
      kinds: btoa('\0'.repeat(count)),
    }
    const decoding = unpackPhotos(list, null, controller.signal)
    controller.abort()
    await expect(decoding).rejects.toMatchObject({ name: 'AbortError' })
    // A cancelled request should never have decoded the entire ID column.
    expect(decoded).toHaveBeenCalled()
    expect(decoded.mock.calls.every(([text]) => text.length < list.ids.length)).toBe(true)
  } finally {
    decoded.mockRestore()
    clock.mockRestore()
  }
})

it('takes what the phone knows without a connection, and asks for the others again', async () => {
  vi.useFakeTimers()
  const photos = await unpackPhotos({ ...LIST, paired: '', pairs: '' })
  vi.mocked(fetchImageHubAssets).mockResolvedValueOnce({
    assets: [details(id(1))],
    total: 1,
    server_missing: true,
  })
  const tiles = groupAssetsByPair(photos.slice(0, 2))
  const { result } = renderHook(() => tiles.map((tile) => useKnownTile(tile)))
  await act(() => vi.advanceTimersByTimeAsync(100))
  expect(result.current.map(({ primary }) => isUnknown(primary))).toEqual([false, true])
  await act(() => vi.advanceTimersByTimeAsync(6_000))
  expect(result.current.map(({ primary }) => isUnknown(primary))).toEqual([false, false])
  expect(vi.mocked(fetchImageHubAssets).mock.lastCall![0].filters!.ids).toEqual([id(2)])
  vi.useRealTimers()
})
