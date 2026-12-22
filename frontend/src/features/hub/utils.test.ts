import { describe, expect, it } from 'vitest'
import type { ImageHubAsset } from '../../shared/api/hub'
import { groupAssetsByPair, photosNotInProject } from './utils'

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
