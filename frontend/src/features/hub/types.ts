import type { ImageHubAsset, MapArea, ImageHubAssetFilters } from '../../shared/api/hub'
import type { ColorLabelValue } from '../../shared/api/assets'

export type HubViewMode = 'grid' | 'list'
export type HubBrowserTab = 'all' | 'project' | 'date' | 'folder'
export type ImgType = 'JPEG' | 'RAW' | 'VIDEO'

export type HubFilterState = {
  types: Set<ImgType>
  rating: number
  label: 'Any' | ColorLabelValue
  dateFrom?: string
  dateTo?: string
  camera?: string
  lens?: string
  /** Kinds that all have to be in the photo. */
  things?: string[]
  /** People and things with a name, by their ids. */
  subjects?: string[]
  aiPicks?: boolean
  origin?: 'original' | 'export'
  /** Chosen on the map. */
  area?: MapArea
}

export type HubTile = {
  id: string
  assetIds: string[]
  primary: ImageHubAsset
  secondary?: ImageHubAsset
  isPaired: boolean
}

export type VirtualMetrics = {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}
