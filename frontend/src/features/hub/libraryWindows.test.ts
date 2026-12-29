import { expect, it } from 'vitest'
import type { InfiniteData } from '@tanstack/react-query'
import type { ImageHubAsset, ImageHubAssetsPage, LibraryWindow } from '../../shared/api/hub'
import { addWindow, windowTiles } from './libraryWindows'

const assets = (start: number, length: number): ImageHubAsset[] =>
  Array.from({ length }, (_, i) => ({
    asset_id: String(start + i),
    original_filename: 'photo.jpg',
    type: 'JPEG',
  }))

it('keeps eight windows and the head, ignores late pages and retains selections', () => {
  const total = 1_000_000
  let data: InfiniteData<ImageHubAssetsPage> = {
    pages: [{ assets: assets(0, 100), total, window_revision: 'active' }],
    pageParams: [null],
  }
  const page = (start: number): LibraryWindow => ({
    start,
    assets: assets(start, 128),
    total,
    revision: 'active',
    stride: 512,
  })
  const picked = new Set(['10003'])
  for (let i = 1; i <= 99; i++) {
    const start = i * 10_000
    data = addWindow(data, page(start), { start, end: start + 40 }, picked)
  }
  const loaded = windowTiles(data.pages)
  expect(loaded.tiles).toHaveLength(100 + 8 * 128)
  expect(loaded.positions.get('10003')).toBe(10003)
  expect(loaded.at(20000)).toBeUndefined()
  expect(loaded.at(990003)?.id).toBe('990003')
  expect(loaded.at(3)?.id).toBe('3')
  expect(addWindow(data, { ...page(45), revision: 'old' }, { start: 45, end: 65 })).toBe(data)
})
