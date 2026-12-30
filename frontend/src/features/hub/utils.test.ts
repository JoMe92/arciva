import { describe, expect, it } from 'vitest'
import type { ImageHubAsset } from '../../shared/api/hub'
import { selectedInOrder } from '../../shared/selectedInOrder'
import {
  countOnPhone,
  groupAssetsByPair,
  groupLibraryPages,
  photosNotInProject,
  tilePositions,
  withPhotoId,
} from './utils'

const photo = (id: string, type: 'JPEG' | 'RAW', projects: string[]): ImageHubAsset => ({
  asset_id: id,
  original_filename: id,
  type,
  is_paired: true,
  pair_id: 'pair',
  projects: projects.map((project_id) => ({ project_id, title: project_id, linked_at: '' })),
})
const missing = (raw: string[], jpeg: string[], projectId: string | null) => {
  const [tile] = groupAssetsByPair([photo('raw', 'RAW', raw), photo('jpeg', 'JPEG', jpeg)])
  return photosNotInProject(tile, projectId).map((asset) => asset.asset_id)
}

describe('photosNotInProject', () => {
  it('offers the missing photo of a pair', () => {
    expect(missing(['a'], ['a', 'b'], 'b')).toEqual(['raw'])
    expect(missing(['a', 'b'], ['a'], 'b')).toEqual(['jpeg'])
  })

  it('offers nothing if the project contains the whole pair', () => {
    expect(missing(['b'], ['b'], 'b')).toEqual([])
  })

  it('offers both photos to a new project', () => {
    expect(missing(['a'], ['a'], null)).toEqual(['jpeg', 'raw'])
  })
})

describe('the positions of tiles across pages', () => {
  const raw = photo('raw', 'RAW', [])
  const jpeg = photo('jpeg', 'JPEG', [])
  const single = (asset_id: string): ImageHubAsset => ({
    asset_id,
    type: 'JPEG',
    original_filename: asset_id,
  })

  it('finds both files of a pair and counts omitted phone photos before grouping', () => {
    const phone = { ...single('local'), on_phone: true }
    const pages = [{ assets: [phone, raw] }, { assets: [raw, single('other'), jpeg] }]
    const { tiles, positions, leftOut } = groupLibraryPages(pages, true)
    expect(leftOut).toBe(1)
    expect(tiles.map((tile) => tile.id)).toEqual(['pair-pair', 'other'])
    expect(tiles[0].primary).toBe(jpeg)
    expect(tiles[0].secondary).toBe(raw)
    expect(tiles[0].assetIds).toEqual(['raw', 'jpeg'])
    expect(positions.has('local')).toBe(false)
    expect(positions.get('other')).toBe(1)
    for (const id of ['raw', 'jpeg', 'pair-pair']) expect(positions.get(id)).toBe(0)
    const all = groupLibraryPages(pages, false)
    expect(all.positions.get('local')).toBe(0)
    expect(all.positions.get('jpeg')).toBe(1)
    expect(all.leftOut).toBe(0)
  })

  it('preserves order for a few picks, a whole range and a filtered list', () => {
    const photos = Array.from({ length: 60 }, (_, i) => single(String(i)))
    const { tiles, positions } = groupLibraryPages([{ assets: [raw, ...photos, jpeg] }], false)
    const picked = new Set(['59', 'gone', 'raw', 'pair-pair', '7'])
    expect(selectedInOrder(tiles, positions, picked)).toEqual([tiles[0], tiles[8], tiles[60]])
    const all = new Set(tiles.map((tile) => tile.id).reverse())
    expect(selectedInOrder(tiles, positions, all)).toEqual(tiles)
    expect(selectedInOrder(tiles.slice(3), tilePositions(tiles.slice(3)), picked)).toEqual([
      tiles[8],
      tiles[60],
    ])
  })

  it('keeps the single file address when the phone renames a photo', () => {
    const [tile] = groupAssetsByPair([single('old')])
    const next = withPhotoId(tile, 'old', 'new')
    expect(next.id).toBe('new')
    expect(next.primary.asset_id).toBe('new')
    expect(next.assetIds).toEqual(['new'])
    expect(tile.assetIds).toEqual(['old'])
  })
})

it('locates either file of a pair across pages, ignoring the repeated photo at the boundary', () => {
  const first = { ...photo('first', 'JPEG', []), is_paired: false }
  const raw = photo('raw', 'RAW', [])
  const jpeg = photo('jpeg', 'JPEG', [])
  const { tiles, positions } = groupLibraryPages([
    { assets: [first, raw] },
    { assets: [raw, jpeg] },
  ])
  expect(tiles.map((tile) => tile.assetIds)).toEqual([['first'], ['raw', 'jpeg']])
  expect(tiles[1].primary).toBe(jpeg)
  for (const id of ['raw', 'jpeg', 'pair-pair']) expect(positions.get(id)).toBe(1)
  expect(selectedInOrder(tiles, positions, new Set(['raw']))).toEqual([])
  expect(selectedInOrder(tiles, positions, new Set(['pair-pair']))).toEqual([tiles[1]])

  const here = tilePositions(tiles.slice(1))
  expect(here.has('first')).toBe(false)
  for (const id of ['raw', 'jpeg', 'pair-pair']) expect(here.get(id)).toBe(0)
})

it('counts local files even on the back of a pair and omits them in server-only lists', () => {
  const local = { ...photo('local', 'RAW', []), on_phone: true }
  const single = { ...local, asset_id: 'single', is_paired: false }
  const pages = [{ assets: [single, local, photo('jpeg', 'JPEG', [])] }]
  expect(countOnPhone(groupLibraryPages(pages).tiles)).toBe(2)
  const { tiles, positions, leftOut } = groupLibraryPages(pages, true)
  expect(countOnPhone(tiles)).toBe(0)
  expect(leftOut).toBe(2)
  expect(positions.has('local')).toBe(false)
  expect(positions.get('jpeg')).toBe(0)
})

it('counts distinct files after backup catches up, keeping the estimate until the last page', () => {
  const files = Array.from({ length: 2654 }, (_, n) => ({
    ...photo(String(n), 'JPEG', []),
    is_paired: false,
  }))
  const first = { assets: files.slice(0, 100), total: 3275, next_cursor: '100' }
  const rest = { assets: files.slice(90), total: 2654 }
  expect(groupLibraryPages([first]).total).toBe(3275)
  expect(groupLibraryPages([first, rest]).total).toBe(2654)
  expect(
    groupLibraryPages([{ assets: [photo('a', 'RAW', []), photo('b', 'JPEG', [])] }]).total
  ).toBe(2)
})
