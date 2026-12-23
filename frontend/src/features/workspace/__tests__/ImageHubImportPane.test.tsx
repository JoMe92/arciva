import { act, render } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { ImageHubAsset } from '../../../shared/api/hub'
import type { HubTile } from '../../hub/types'
import { groupAssetsByPair } from '../../hub/utils'
import ImageHubImportPane from '../ImageHubImportPane'

type BrowserProps = {
  onToggleSelection: (id: string, tile: HubTile) => void
  onTilesLoaded: (tiles: HubTile[]) => void
}
let browser: BrowserProps
vi.mock('../../hub/ImageHubBrowser', () => ({
  default: (props: BrowserProps) => {
    browser = props
    return null
  },
}))

const photo = (id: string, type: 'JPEG' | 'RAW'): ImageHubAsset => ({
  asset_id: id,
  original_filename: id,
  type,
  is_paired: true,
  pair_id: 'pair',
})

it('adds the second photo of a selected pair when it is loaded later', () => {
  const onSelectionChange = vi.fn()
  render(<ImageHubImportPane currentProjectId="project" onSelectionChange={onSelectionChange} />)
  const selection = () =>
    onSelectionChange.mock.lastCall?.[0].map((item: ImageHubAsset) => item.asset_id)

  const [firstPage] = groupAssetsByPair([photo('raw', 'RAW')])
  act(() => browser.onToggleSelection(firstPage.id, firstPage))
  expect(selection()).toEqual(['raw'])

  act(() => browser.onTilesLoaded(groupAssetsByPair([photo('raw', 'RAW'), photo('jpeg', 'JPEG')])))
  expect(selection()).toEqual(['jpeg', 'raw'])
})
