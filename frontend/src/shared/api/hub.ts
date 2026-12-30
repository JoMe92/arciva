import { read } from './early'
import { errorFrom, request } from './request'
import type { ColorLabelValue, PhotoOrder } from './assets'
import type { PhotoKind } from './photoKind'
import type { PhotoSource } from './photoSource'
import type { PhotoChanges } from '../hooks/useChanges'
import type { AiState } from './ai'
import type { ProcessingState } from './processing'
import type { ClientFilter } from './galleries'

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
  /** Without a connection: these are only the projects and photos that the phone has itself. */
  server_missing?: boolean
}

export type ImageHubAssetType = 'JPEG' | 'RAW' | 'VIDEO'

export type ImageHubAsset = {
  asset_id: string
  original_filename: string
  type: ImageHubAssetType
  /** Imported from a folder for finished photos, so it is no original. */
  exported?: boolean
  /** Missing if the server is older, or if nobody has said. */
  source?: PhotoSource
  /** Of a photo of a phone, such as "screenshot". */
  kind?: string | null
  /** A tiny blurred picture (ThumbHash). Missing if the server is older. */
  placeholder?: string | null
  /** Only the phone has it, see `shared/library`. The server never says this. */
  on_phone?: boolean
  /** The server has it as well, but the picture comes from the file on this phone. */
  from_file?: boolean
  /** The file could not be read, so there is no picture of it. */
  broken?: boolean
  /** Its import was left before the file arrived. Only in the trash. */
  not_uploaded?: boolean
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
  ai_rating?: number | null
  ai_pick?: boolean
  /** The AI suggests to delete this phone photo. Missing if the server is older. */
  ai_discard?: boolean
  label?: ColorLabelValue | null
  projects?: {
    project_id: string
    title: string
    linked_at: string
    metadata_state?: {
      edits?: Record<string, unknown> | null
      picked?: boolean
      rejected?: boolean
    } | null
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
  /** Photos that only the phone has are missing, as it cannot answer one of the filters. */
  phone_left_out?: boolean
  /** Without a connection: photos of the server are missing, as the app has not kept them. */
  server_missing?: boolean
  /** Direct jumps are available for this particular first page. */
  window_revision?: string
  /** Position of a window in the list. */
  start?: number
  /** Sample dates for the handle while the destination is still loading. */
  dates?: string[] | null
  stride?: number
}

/** In degrees. West is greater than east if the area crosses the date line. */
export type MapArea = { south: number; west: number; north: number; east: number }

export type PhotoPlace = { latitude: number; longitude: number; asset_count: number }

export type PhotoPlaces = {
  places: PhotoPlace[]
  /** The map in detail, if the server has one. */
  tiles: { url: string; attribution: string } | null
}

export type ImageHubAssetFilters = {
  /** Exact personal ratings always refer to one project, also in smart albums. */
  feedback?: ClientFilter & { project?: string }
  types?: ImageHubAssetType[]
  ratings?: number[]
  labels?: ColorLabelValue[]
  dateFrom?: string
  dateTo?: string
  cameras?: string[]
  lenses?: string[]
  /** Kinds, such as "bicycle". All of them have to be in the photo. */
  things?: string[]
  /** Ids of people and things with a name, all in the photo. */
  subjects?: string[]
  search?: string
  /** Only what the AI finds good enough for a portfolio. */
  aiPicks?: boolean
  /** Only phone photos that the AI suggests to delete. Only for a server with `phone-ai`. */
  aiDiscards?: boolean
  /** Finished photos, or all others. */
  origin?: 'original' | 'export'
  /** Photos of a phone, or all others. Only for a server with `photo-source`,
   *  and kinds of them for one with `photo-kinds`. */
  source?: 'phone' | 'not-phone' | 'unknown' | 'no-screenshots-or-documents' | `phone:${PhotoKind}`
  /** Taken in this part of the map. */
  area?: MapArea
  /** Only these photos, in this order. */
  ids?: string[]
}

export type FetchImageHubProjectParams = {
  query?: string
  sort?: string
  cursor?: string | null
  limit?: number
}

export type FetchImageHubAssetsParams = {
  mode: 'all' | 'project' | 'date' | 'folder'
  projectId?: string
  year?: number
  month?: number
  day?: number
  /** With the folders below it. */
  folder?: string
  /** Without it, a project has the last added photos first, and everything else the newest. */
  sort?: PhotoOrder
  cursor?: string | null
  view?: 'grid' | 'list'
  limit?: number
  filters?: ImageHubAssetFilters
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
  if (filters.feedback) payload.feedback = filters.feedback
  if (filters.labels && filters.labels.length) payload.labels = filters.labels
  if (filters.cameras?.length) payload.cameras = filters.cameras
  if (filters.lenses?.length) payload.lenses = filters.lenses
  if (filters.things?.length) payload.things = filters.things
  if (filters.subjects?.length) payload.subjects = filters.subjects
  if (filters.dateFrom) payload.dateFrom = filters.dateFrom
  if (filters.dateTo) payload.dateTo = filters.dateTo
  if (filters.search?.trim()) payload.search = filters.search.trim()
  if (filters.aiPicks) payload.aiPicks = true
  if (filters.aiDiscards) payload.aiDiscards = true
  if (filters.origin) payload.origin = filters.origin
  if (filters.source) payload.source = filters.source
  if (filters.area) payload.area = filters.area
  if (filters.ids) payload.ids = filters.ids
  if (!Object.keys(payload).length) return undefined
  return JSON.stringify(payload)
}

const withQuery = (path: string, search: URLSearchParams) => {
  const query = search.toString()
  return query ? `${path}?${query}` : path
}

async function get<T>(path: string, search: URLSearchParams, signal?: AbortSignal): Promise<T> {
  const res = await read(withQuery(path, search), signal ? { signal } : undefined)
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as T
}

export const fetchPhotoPlaces = (source?: ImageHubAssetFilters['source']) =>
  get<PhotoPlaces>('/v1/image-hub/places', buildQueryString({ source }))

export const fetchOriginalsSize = () =>
  request<{ photos: number; bytes: number }>('/v1/image-hub/originals')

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

const listQuery = (params: FetchImageHubAssetsParams) => ({
  mode: params.mode,
  project_id: params.projectId,
  year: params.year,
  month: params.month,
  day: params.day,
  folder: params.folder,
  sort: params.sort,
  cursor: params.cursor,
  filters: serializeFilters(params.filters),
})

/** Photos of the library that are loaded first. */
export const FIRST_LIBRARY_PHOTOS = 100

const assetsQuery = (params: FetchImageHubAssetsParams) =>
  buildQueryString({ ...listQuery(params), view: params.view, limit: params.limit })

/** What the library asks for when it opens with all photos. */
export const libraryStartPath = (filters?: ImageHubAssetFilters) =>
  withQuery(
    '/v1/image-hub/assets',
    assetsQuery({ mode: 'all', limit: FIRST_LIBRARY_PHOTOS, filters })
  )

export function fetchImageHubAssets(params: FetchImageHubAssetsParams) {
  return get<ImageHubAssetsPage>('/v1/image-hub/assets', assetsQuery(params))
}

export type LibraryWindow = {
  revision: string
  start: number
  assets: ImageHubAsset[]
  total: number
  dates?: string[] | null
  stride: number
  position?: number | null
}

export function fetchLibraryWindow(
  revision: string,
  target: number | string,
  overview: boolean,
  signal: AbortSignal,
  limit?: number
) {
  const search = buildQueryString({
    mode: 'all',
    revision,
    limit,
    ...(typeof target === 'number' ? { at: target } : { around: target }),
    overview: overview ? 1 : undefined,
  })
  return request<LibraryWindow>(withQuery('/v1/image-hub/assets/window', search), { signal })
}

/** Rows of numbers in Base64, little-endian, with one entry for each photo. */
export type CompactPhotoList = {
  /** Photos in the whole list. */
  total: number
  /** Photos in this answer. */
  count: number
  /** 16 bytes each. */
  ids: string
  /** Milliseconds as float64: the clock of the camera, or the import in UTC. */
  times: string
  /** 0 JPEG, 1 RAW, 2 video, and 4 more if the time is that of the import. */
  kinds: string
  /** Positions of photos of a pair as uint32, and the pair of each of them. */
  paired: string
  pairs: string
  /** Positions of the photos in the project `memberOf`, as uint32. */
  members: string
  /** As in `ImageHubAssetsPage`. */
  server_missing?: boolean
}

/** All photos of a list from the cursor on, in the same order, with hardly any details. */
export function fetchCompactPhotos(
  params: Omit<FetchImageHubAssetsParams, 'view' | 'limit'> & {
    memberOf?: string | null
    revision?: string
  },
  signal?: AbortSignal
) {
  return get<CompactPhotoList>(
    '/v1/image-hub/assets/compact',
    buildQueryString({
      ...listQuery(params),
      member_of: params.memberOf,
      revision: params.revision,
    }),
    signal
  )
}

/** Also names photos that are deleted by now. */
export type LibraryChanges = PhotoChanges & {
  window_revision?: string
  ids: string[]
  import_state: ProcessingState
  /** Only while the assistant looks at photos by itself. */
  ai: AiState | null
}

export const fetchLibraryChanges = (since?: string) =>
  get<LibraryChanges>('/v1/image-hub/changes', buildQueryString({ since }))

export type ImageHubFolder = {
  path: string
  /** Including the folders below. */
  asset_count: number
  /** Its name says that it has finished photos. */
  exported: boolean
}

/** The folders the photos were imported from, each after the one it is in. */
export const fetchImageHubFolders = (filters?: ImageHubAssetFilters) =>
  get<ImageHubFolder[]>(
    '/v1/image-hub/folders',
    buildQueryString({ filters: serializeFilters(filters) })
  )

/** Quarters of a full turn, clockwise. */
export type Quarters = 1 | 2 | 3

export type TurnedPhoto = Pick<
  ImageHubAsset,
  'asset_id' | 'width' | 'height' | 'thumb_url' | 'medium_url' | 'grid_url' | 'preview_url'
>

/** Finds photos that are not upright, without turning them. */
export const findTurns = (assetIds: string[]) =>
  request<{ asset_id: string; quarters: Quarters }[]>('/v1/image-hub/assets:find-turns', {
    method: 'POST',
    body: JSON.stringify({ asset_ids: assetIds }),
  })

/** Turns photos clockwise. The answer lacks photos that cannot be turned. */
export const turnLibraryPhotos = (assetIds: string[], quarters: Quarters) =>
  request<TurnedPhoto[]>('/v1/image-hub/assets:turn', {
    method: 'POST',
    body: JSON.stringify({ asset_ids: assetIds, quarters }),
  })

export type PhotoDatesChange = {
  /** Time on the clock of the camera, without a zone. */
  taken_at?: string
  shift_seconds?: number
  from_file?: true
}
type RestoredDate = {
  asset_id: string
  taken_at: string | null
  /** False if the date in the file may replace this one. */
  chosen: boolean
}
export type PhotoDate = RestoredDate & { previous: string | null; previous_chosen: boolean }

/** Returns the photos that have another date now. */
export const changePhotoDates = (assetIds: string[], change: PhotoDatesChange) =>
  request<PhotoDate[]>('/v1/image-hub/assets:date', {
    method: 'POST',
    body: JSON.stringify({ asset_ids: assetIds, ...change }),
  })

export const restorePhotoDates = (dates: RestoredDate[]) =>
  request<PhotoDate[]>('/v1/image-hub/assets:date', {
    method: 'POST',
    body: JSON.stringify({ dates }),
  })

/** What is missing stays as it is, an empty text is removed. */
export type PhotoTexts = {
  title?: string | null
  caption?: string | null
  keywords?: string[] | null
  copyright?: string | null
}
export type PhotoTextsChange = PhotoTexts & {
  add_keywords?: string[]
  remove_keywords?: string[]
}
type TextsOfPhoto = { asset_id: string; texts: PhotoTexts }
export type ChangedTexts = TextsOfPhoto & { previous: PhotoTexts }

const postTexts = (body: object) =>
  request<ChangedTexts[]>('/v1/image-hub/assets:texts', {
    method: 'POST',
    body: JSON.stringify(body),
  })

/** Returns the photos that have other texts now. */
export const changePhotoTexts = (assetIds: string[], change: PhotoTextsChange) =>
  postTexts({ asset_ids: assetIds, ...change })

export const restorePhotoTexts = (photos: TextsOfPhoto[]) => postTexts({ photos })

/** What a scan of film does not know about the photo. */
export type FilmData = {
  stock?: string | null
  format?: string | null
  iso?: number | null
  camera?: string | null
  lens?: string | null
  aperture?: number | null
  /** In seconds, such as 1/125. */
  shutter?: string | null
  roll?: string | null
  frame?: number | null
  process?: string | null
  lab?: string | null
  scanner?: string | null
}
/** What is missing stays as it is, empty values are removed. */
export type FilmDataChange = {
  film?: FilmData
  /** Numbers the frames in the order of the photos. */
  first_frame?: number
}
type FilmDataOfPhoto = { asset_id: string; film: FilmData }
export type ChangedFilmData = FilmDataOfPhoto & { previous: FilmData }

const postFilmData = (body: object) =>
  request<ChangedFilmData[]>('/v1/image-hub/assets:film', {
    method: 'POST',
    body: JSON.stringify(body),
  })

/** Returns the photos for which something else is known now. */
export const changeFilmData = (assetIds: string[], change: FilmDataChange) =>
  postFilmData({ asset_ids: assetIds, ...change })

export const restoreFilmData = (photos: FilmDataOfPhoto[]) => postFilmData({ photos })

/** What was entered for other photos, the most frequent first. */
export const listFilmData = () =>
  request<Partial<Record<keyof FilmData, string[]>>>('/v1/image-hub/film-data')

export type Place = { latitude: number; longitude: number }
/** Without values, the photo has no place. Null stands for the place in the file. */
type ChosenPlace = Place | { latitude: null; longitude: null } | null
export type PhotoPlacesChange = {
  place?: ChosenPlace
  track?: {
    points: [number, number, number][]
    /** How far the clock of the camera was ahead of UTC. */
    utc_offset_minutes: number
    replace: boolean
  }
  from_file?: true
}
type PlaceOfPhoto = { asset_id: string; place: ChosenPlace }
export type ChangedPlace = PlaceOfPhoto & { previous: ChosenPlace }

const postPlaces = (body: object) =>
  request<ChangedPlace[]>('/v1/image-hub/assets:place', {
    method: 'POST',
    body: JSON.stringify(body),
  })

/** Returns the photos that have another place now. */
export const changePhotoPlaces = (assetIds: string[], change: PhotoPlacesChange) =>
  postPlaces({ asset_ids: assetIds, ...change })

export const restorePhotoPlaces = (photos: PlaceOfPhoto[]) => postPlaces({ photos })

export type ImageHubFacet = { name: string; asset_count: number }
export type ImageHubFacets = {
  cameras: ImageHubFacet[]
  lenses: ImageHubFacet[]
  things: (ImageHubFacet & { key: string })[]
}

/** Cameras, lenses and kinds of things that occur in the library or in a project. */
export function fetchImageHubFacets({
  projectId,
  source,
}: { projectId?: string; source?: ImageHubAssetFilters['source'] } = {}) {
  return get<ImageHubFacets>(
    '/v1/image-hub/facets',
    buildQueryString({ project_id: projectId, source })
  )
}

/** Ids of the photos in a project that match. */
export function fetchImageHubMatches(projectId: string, filters: ImageHubAssetFilters) {
  return get<string[]>(
    '/v1/image-hub/matches',
    buildQueryString({ project_id: projectId, filters: serializeFilters(filters) })
  )
}
