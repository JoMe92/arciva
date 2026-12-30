import type { ImageHubAsset, MapArea, ImageHubAssetFilters } from '../../shared/api/hub'
import type { ColorLabelValue } from '../../shared/api/assets'
import type { PhonePhoto } from '../../shared/phone'

export type HubViewMode = 'grid' | 'list'
export type HubBrowserTab = 'all' | 'project' | 'date' | 'folder'
export type ImgType = 'JPEG' | 'RAW' | 'VIDEO'

export type HubFilterState = {
  types: Set<ImgType>
  rating: number
  feedback?: ImageHubAssetFilters['feedback']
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
  aiDiscards?: boolean
  origin?: 'original' | 'export'
  source?: ImageHubAssetFilters['source']
  /** Chosen on the map. */
  area?: MapArea
  /** Photos that look like one of them, the closest first. */
  alike?: string[]
}

export type HubTile = {
  id: string
  assetIds: string[]
  primary: ImageHubAsset
  secondary?: ImageHubAsset
  isPaired: boolean
  /** Only on this phone so far. The server knows nothing of it. */
  phone?: PhonePhoto
}

export type VirtualMetrics = {
  scrollTop: number
  scrollHeight: number
  clientHeight: number
}
