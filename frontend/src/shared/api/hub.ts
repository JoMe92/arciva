import { requireBase } from './base'
import { request } from './request'
import type { ColorLabelValue } from './assets'

export type ImageHubProject = {
  project_id: string
  name: string
  cover_thumb?: string | null
  asset_count: number
  updated_at?: string | null
}

export type ImageHubProjectListResponse = {
  projects: ImageHubProject[]
  next_cursor?: string | null
}

export type ImageHubAssetType = 'JPEG' | 'RAW'

export type ImageHubAsset = {
  asset_id: string
  original_filename: string
  type: ImageHubAssetType
  width?: number | null
  height?: number | null
  camera_model?: string | null
  created_at?: string | null
  taken_at?: string | null
  thumb_url?: string | null
  medium_url?: string | null
  grid_url?: string | null
  preview_url?: string | null
  is_paired?: boolean
  pair_id?: string | null
  rating?: number | null
  label?: ColorLabelValue | null
  projects?: {
    project_id: string
    title: string
    linked_at: string
    metadata_state?: unknown | null
  }[]
}

export type ImageHubDateBucket = {
  key: string
  year: number
  month?: number | null
  day?: number | null
  label: string
  asset_count: number
}

export type ImageHubAssetsPage = {
  assets: ImageHubAsset[]
  /** Photos in the whole source, not only on this page. */
  total: number
  next_cursor?: string | null
  buckets?: ImageHubDateBucket[]
}

export type ImageHubAssetFilters = {
  types?: ImageHubAssetType[]
  ratings?: number[]
  labels?: ColorLabelValue[]
  dateFrom?: string
  dateTo?: string
  cameras?: string[]
  lenses?: string[]
  search?: string
}

export type FetchImageHubProjectParams = {
  query?: string
  sort?: string
  cursor?: string | null
  limit?: number
}

export type FetchImageHubAssetsParams = {
  mode: 'all' | 'project' | 'date'
  projectId?: string
  year?: number
  month?: number
  day?: number
  cursor?: string | null
  view?: 'grid' | 'list'
  limit?: number
  filters?: ImageHubAssetFilters
}

export type ImageHubAssetStatus = {
  already_linked: boolean
  other_projects: string[]
}

function buildQueryString(params: Record<string, string | number | null | undefined>) {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    search.set(key, String(value))
  })
  return search
}

function serializeFilters(filters?: ImageHubAssetFilters) {
  if (!filters) return undefined
  const payload: Record<string, unknown> = {}
  if (filters.types && filters.types.length) payload.types = filters.types
  if (filters.ratings && filters.ratings.length) payload.ratings = filters.ratings
  if (filters.labels && filters.labels.length) payload.labels = filters.labels
  if (filters.cameras?.length) payload.cameras = filters.cameras
  if (filters.lenses?.length) payload.lenses = filters.lenses
  if (filters.dateFrom) payload.dateFrom = filters.dateFrom
  if (filters.dateTo) payload.dateTo = filters.dateTo
  if (filters.search?.trim()) payload.search = filters.search.trim()
  if (!Object.keys(payload).length) return undefined
  return JSON.stringify(payload)
}

async function get<T>(path: string, search: URLSearchParams): Promise<T> {
  const query = search.toString()
  const res = await fetch(requireBase(query ? `${path}?${query}` : path), {
    credentials: 'include',
  })
  if (!res.ok) throw new Error((await res.text()) || `Request failed with status ${res.status}`)
  return (await res.json()) as T
}

export function fetchImageHubProjects(params: FetchImageHubProjectParams = {}) {
  return get<ImageHubProjectListResponse>(
    '/v1/image-hub/projects',
    buildQueryString({
      query: params.query,
      sort: params.sort,
      cursor: params.cursor,
      limit: params.limit,
    })
  )
}

export function fetchImageHubAssets(params: FetchImageHubAssetsParams) {
  return get<ImageHubAssetsPage>(
    '/v1/image-hub/assets',
    buildQueryString({
      mode: params.mode,
      project_id: params.projectId,
      year: params.year,
      month: params.month,
      day: params.day,
      cursor: params.cursor,
      view: params.view,
      limit: params.limit,
      filters: serializeFilters(params.filters),
    })
  )
}

export type TurnedPhoto = Pick<
  ImageHubAsset,
  'asset_id' | 'width' | 'height' | 'thumb_url' | 'medium_url' | 'grid_url' | 'preview_url'
>

/** Turns photos clockwise. The answer lacks photos that cannot be turned. */
export const turnLibraryPhotos = (assetIds: string[], quarters: 1 | 3) =>
  request<TurnedPhoto[]>('/v1/image-hub/assets:turn', {
    method: 'POST',
    body: JSON.stringify({ asset_ids: assetIds, quarters }),
  })

export type ImageHubFacet = { name: string; asset_count: number }
export type ImageHubFacets = { cameras: ImageHubFacet[]; lenses: ImageHubFacet[] }

/** Cameras and lenses that occur in the library or in a project. */
export function fetchImageHubFacets(projectId?: string) {
  return get<ImageHubFacets>('/v1/image-hub/facets', buildQueryString({ project_id: projectId }))
}

/** Ids of the photos in a project that match. */
export function fetchImageHubMatches(projectId: string, filters: ImageHubAssetFilters) {
  return get<string[]>(
    '/v1/image-hub/matches',
    buildQueryString({ project_id: projectId, filters: serializeFilters(filters) })
  )
}

export function fetchImageHubAssetStatus(assetId: string, currentProjectId?: string | null) {
  return get<ImageHubAssetStatus>(
    '/v1/image-hub/asset-status',
    buildQueryString({ asset_id: assetId, current_project_id: currentProjectId })
  )
}
