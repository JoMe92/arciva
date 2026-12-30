import { createElement, type ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider, type InfiniteData } from '@tanstack/react-query'
import * as hub from '../../shared/api/hub'
import { newPlace } from '../../shared/gridPlace'
import type { ImageHubAsset, ImageHubAssetsPage, LibraryWindow } from '../../shared/api/hub'
import { addWindow, useLibraryWindows, windowTiles } from './libraryWindows'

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

it('checks a short selection across a gap using one window, even backwards', async () => {
  const client = new QueryClient()
  const total = 300_000
  const head = { assets: assets(0, 100), total, window_revision: 'active', dates: ['2023'] }
  const pages = [head, { start: 228, assets: assets(228, 128), total }]
  const key = ['photos']
  client.setQueryData(key, { pages, pageParams: [null, 228] })
  const fetch = vi.spyOn(hub, 'fetchLibraryWindow')
  const compact = vi.spyOn(hub, 'fetchCompactPhotos')
  const page = { revision: 'active', total, start: 99, stride: 512, assets: assets(99, 130) }
  const { result, unmount } = renderHook(
    () =>
      useLibraryWindows(
        JSON.stringify(key),
        head,
        windowTiles(pages),
        undefined,
        { current: newPlace() },
        null
      ),
    {
      wrapper: ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children),
    }
  )
  const apply = vi.fn()
  const failure = vi.fn()
  try {
    for (const bad of [
      { revision: 'old' },
      { assets: assets(99, 129) },
      { assets: assets(100, 130) },
      { assets: [...assets(99, 129), ...assets(103, 1)] },
    ]) {
      fetch.mockResolvedValueOnce({ ...page, ...bad })
      await act(() => result.current.select(228, 99, apply, failure))
    }
    expect(failure).toHaveBeenCalledTimes(4)
    expect(apply).not.toHaveBeenCalled()
    fetch.mockResolvedValueOnce(page)
    await act(() => result.current.select(228, 99, apply, failure))
    expect(compact).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenLastCalledWith('active', 99, false, expect.any(AbortSignal), 130)
    expect(apply).toHaveBeenCalledWith(page.assets.map((asset) => asset.asset_id))
    const cached = client.getQueryData<InfiniteData<ImageHubAssetsPage>>(key)!
    expect(windowTiles(cached.pages).at(117)?.id).toBe('117')
    expect(cached.pages[0].window_revision).toBe('active')
  } finally {
    unmount()
    fetch.mockRestore()
    compact.mockRestore()
    client.clear()
  }
})
