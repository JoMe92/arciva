import { describe, expect, it } from 'vitest'
import type { ImageHubAsset } from '../../shared/api/hub'
import {
  groupAssetsByPair,
  photosNotInProject,
  pickedInOrder,
  tilesOfPages,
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
    const { tiles, positions, leftOut } = tilesOfPages(pages, true)
    expect(leftOut).toBe(1)
    expect(tiles.map((tile) => tile.id)).toEqual(['pair-pair', 'other'])
    expect(tiles[0].primary).toBe(jpeg)
    expect(tiles[0].secondary).toBe(raw)
    expect(tiles[0].assetIds).toEqual(['raw', 'jpeg'])
    expect(positions.has('local')).toBe(false)
    expect(positions.get('other')).toBe(1)
    for (const id of ['raw', 'jpeg', 'pair-pair']) expect(positions.get(id)).toBe(0)
    const all = tilesOfPages(pages, false)
    expect(all.positions.get('local')).toBe(0)
    expect(all.positions.get('jpeg')).toBe(1)
    expect(all.leftOut).toBe(0)
  })

  it('preserves order for a few picks, a whole range and a filtered list', () => {
    const photos = Array.from({ length: 60 }, (_, i) => single(String(i)))
    const { tiles, positions } = tilesOfPages([{ assets: [raw, ...photos, jpeg] }], false)
    const picked = new Set(['59', 'gone', 'raw', 'pair-pair', '7'])
    expect(pickedInOrder(tiles, positions, picked)).toEqual([tiles[0], tiles[8], tiles[60]])
    const all = new Set(tiles.map((tile) => tile.id).reverse())
    expect(pickedInOrder(tiles, positions, all)).toEqual(tiles)
    expect(pickedInOrder(tiles.slice(3), undefined, picked)).toEqual([tiles[8], tiles[60]])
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
