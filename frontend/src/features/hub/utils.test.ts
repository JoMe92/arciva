import { describe, expect, it } from 'vitest'
import type { ImageHubAsset } from '../../shared/api/hub'
import { selectedInOrder } from '../../shared/selectedInOrder'
import {
  countOnPhone,
  groupAssetsByPair,
  groupLibraryPages,
  photosNotInProject,
  tilePositions,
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
