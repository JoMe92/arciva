import type { PhotoSource } from './photoSource'
import type { FilmData } from './hub'
import { requireBase, withBase } from './base'
import { isKept, read, requestEarly } from './early'
import { storedPhotoOrder } from '../photoOrder'
import { errorFrom, request } from './request'
import type { PhotoChanges } from '../hooks/useChanges'
import { send } from './send'
import { t } from '../i18n'

export type AssetStatus =
  'UPLOADING' | 'QUEUED' | 'PROCESSING' | 'READY' | 'DUPLICATE' | 'MISSING_SOURCE' | 'ERROR'

export type ColorLabelValue = 'None' | 'Red' | 'Green' | 'Blue' | 'Yellow' | 'Purple'

export type AssetListItem = {
  id: string
  status: AssetStatus
  thumb_url?: string | null
  /** About 1024 px, for large tiles and high-density screens. */
  medium_url?: string | null
  grid_url?: string | null
  preview_url?: string | null
  original_filename?: string | null
  taken_at?: string | null
  metadata_warnings?: string[]
  /** The import, which counts for the order if there is no capture date. */
  created_at?: string | null
  width?: number | null
  height?: number | null
  is_preview?: boolean
  preview_order?: number | null
  basename?: string | null
  pair_id?: string | null
  pair_role?: 'JPEG' | 'RAW' | null
  paired_asset_id?: string | null
  paired_asset_type?: 'JPEG' | 'RAW' | null
  stack_primary_asset_id?: string | null
  rating?: number
  color_label?: ColorLabelValue
  picked?: boolean
  rejected?: boolean
  metadata_source_project_id?: string | null
  metadata_state?: Pick<MetadataState, 'edits'> | null
  /** Imported from a folder for finished photos, so it is no original. */
  exported?: boolean
  /** Missing if the server is older, or if nobody has said. */
  source?: PhotoSource
  kind?: string | null
  /** A tiny blurred picture (ThumbHash). Missing if the server is older. */
  placeholder?: string | null
  /** Quarters of a full turn. Edits are for the turned photo. */
  turn?: number
  /** Only the phone has it, see `shared/library`. The server never says this. */
  on_phone?: boolean
}

export type AssetDerivative = {
  variant: string
  width: number
  height: number
  url: string
}

export type AssetDetail = {
  id: string
  status: AssetStatus
  original_filename: string
  mime: string
  size_bytes: number
  width?: number | null
  height?: number | null
  taken_at?: string | null
  storage_uri?: string | null
  sha256?: string | null
  reference_count: number
  queued_at?: string | null
  processing_started_at?: string | null
  completed_at?: string | null
  last_error?: string | null
  metadata_warnings?: string[]
  thumb_url?: string | null
  preview_url?: string | null
  derivatives: AssetDerivative[]
  metadata?: Record<string, unknown> | null
  /** What can be seen, from the file or from Claude. */
  description?: string | null
  title?: string | null
  keywords?: string[]
  copyright?: string | null
  film?: FilmData | null
  latitude?: number | null
  longitude?: number | null
  rating?: number
  color_label?: ColorLabelValue
  picked?: boolean
  rejected?: boolean
  metadata_state?: MetadataState | null
  format?: string | null
  pixel_format?: string | null
  pixel_hash?: string | null
  projects?: AssetProjectUsage[] | null
  /** Where the file was when it was imported. */
  folders?: string[]
  exported?: boolean
  source?: PhotoSource
  kind?: string | null
  /** From the phone. The list of the project may know newer edits. */
  kept?: boolean
  /** When the page asked, on the clock of `performance`. It may have saved edits since. */
  askedAt?: number
  /** Only the phone has it, see `shared/library`. The server never says this. */
  on_phone?: boolean
}

export type MetadataState = {
  id: string
  link_id: string
  project_id: string
  rating: number
  color_label: ColorLabelValue
  picked: boolean
  rejected: boolean
  /** Who gave the stars and why, if it was not the user. */
  rating_basis?: { by: 'ai' | 'assistant'; reason: string | null; at: string } | null
  edits?: Record<string, unknown> | null
  source_project_id?: string | null
  created_at: string
  updated_at: string
}

export type AssetProjectUsage = {
  project_id: string
  name: string
  cover_thumb?: string | null
  last_modified?: string | null
  preview_image_url?: string | null
  last_updated_label?: string | null
  is_current_project?: boolean
}

type LinkResponse = {
  linked: number
  duplicates: number
  items: AssetListItem[]
}

export type AssetInteractionUpdateResponse = {
  items: AssetListItem[]
}

export function assetThumbUrl(item: AssetListItem): string | null {
  return withBase(item.thumb_url ?? null)
}

export function assetPreviewUrl(item: AssetListItem): string | null {
  const candidate = item.preview_url ?? item.thumb_url ?? null
  return withBase(candidate)
}

export type PhotoOrder = 'newest' | 'oldest' | 'added' | 'name'

/** A large project takes a moment, its first photos do not. */
export const FIRST_PHOTOS = 200

export const projectAssetsPath = (projectId: string, sort: PhotoOrder, limit?: number) =>
  `/v1/projects/${projectId}/assets?sort=${sort}${limit ? `&limit=${limit}` : ''}`

/** While the workspace code loads. Its first read takes over this answer. */
export function requestFirstPhotos(projectId: string) {
  requestEarly(projectAssetsPath(projectId, storedPhotoOrder(), FIRST_PHOTOS))
}

/** All photos of a project, or only the first ones. */
export async function listProjectAssets(
  projectId: string,
  sort: PhotoOrder,
  { limit, signal }: { limit?: number; signal?: AbortSignal } = {}
): Promise<AssetListItem[]> {
  const res = await read(projectAssetsPath(projectId, sort, limit), { signal })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as AssetListItem[]
}

/** Photos that are new or changed, for a list that is loaded already. */
export type ProjectChanges = PhotoChanges & {
  /** All photos in the project. */
  total: number
  items: AssetListItem[]
}

export const fetchProjectChanges = (
  projectId: string,
  sort: PhotoOrder,
  since?: string,
  signal?: AbortSignal
) =>
  request<ProjectChanges>(
    `/v1/projects/${projectId}/assets/changes?${new URLSearchParams({ sort, ...(since && { since }) })}`,
    { signal }
  )

export async function fetchPhotoOrder(
  projectId: string,
  sort: PhotoOrder,
  signal?: AbortSignal
): Promise<string[]> {
  const res = await send(withBase(`/v1/projects/${projectId}/assets/order?sort=${sort}`)!, {
    credentials: 'include',
    signal,
  })
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as string[]
}

export async function linkAssetsToProject(
  projectId: string,
  payload: {
    assetIds: string[]
    inheritance?: Record<string, string | null | undefined>
    /** Take over rating and edits of the project a photo was added to last. */
    inheritLatest?: boolean
  }
): Promise<LinkResponse> {
  const body: Record<string, unknown> = { asset_ids: payload.assetIds }
  if (payload.inheritLatest) body.inherit_latest = true
  if (payload.inheritance) {
    const entries = Object.entries(payload.inheritance).filter(
      ([, value]) => typeof value === 'string' && value
    )
    if (entries.length) {
      body.inheritance = Object.fromEntries(entries)
    }
  }
  const res = await send(withBase(`/v1/projects/${projectId}/assets:link`)!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as LinkResponse
}

export async function getAsset(
  assetId: string,
  options: { projectId?: string; signal?: AbortSignal } = {}
): Promise<AssetDetail> {
  const query = options.projectId ? `?project_id=${encodeURIComponent(options.projectId)}` : ''
  const res = await send(withBase(`/v1/assets/${assetId}${query}`)!, {
    credentials: 'include',
    signal: options.signal,
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  const detail = (await res.json()) as AssetDetail
  return isKept(res) ? { ...detail, kept: true } : detail
}

/** Reads the file of a photo again, like after the import. */
export const reprocessAsset = (assetId: string) =>
  request<AssetDetail>(`/v1/assets/${assetId}/reprocess`, { method: 'POST' })

export async function updateAssetPreview(
  projectId: string,
  assetId: string,
  isPreview: boolean,
  options: { makePrimary?: boolean } = {}
): Promise<AssetListItem> {
  const res = await send(withBase(`/v1/projects/${projectId}/assets/${assetId}/preview`)!, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ is_preview: isPreview, make_primary: Boolean(options.makePrimary) }),
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as AssetListItem
}

/** Turns photos clockwise. The answer lacks photos that cannot be turned. */
export async function turnPhotos(
  projectId: string,
  assetIds: string[],
  quarters: 1 | 2 | 3
): Promise<AssetListItem[]> {
  const res = await send(withBase(`/v1/projects/${projectId}/assets:turn`)!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ asset_ids: assetIds, quarters }),
  })
  if (!res.ok) throw await errorFrom(res)
  return ((await res.json()) as AssetInteractionUpdateResponse).items
}

export async function updateAssetInteractions(
  projectId: string,
  payload: {
    assetIds: string[]
    rating?: number
    colorLabel?: ColorLabelValue
    picked?: boolean
    rejected?: boolean
  },
  init?: RequestInit
): Promise<AssetInteractionUpdateResponse> {
  if (!payload.assetIds.length) {
    throw new Error('At least one asset id is required')
  }
  const body: Record<string, unknown> = {
    asset_ids: payload.assetIds,
  }
  if (typeof payload.rating === 'number') body.rating = payload.rating
  if (typeof payload.colorLabel === 'string') body.color_label = payload.colorLabel
  if (typeof payload.picked === 'boolean') body.picked = payload.picked
  if (typeof payload.rejected === 'boolean') body.rejected = payload.rejected

  const res = await send(withBase(`/v1/projects/${projectId}/assets/interactions:apply`)!, {
    ...init,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as AssetInteractionUpdateResponse
}

export async function listAssetProjects(
  assetId: string,
  signal?: AbortSignal
): Promise<AssetProjectUsage[]> {
  const res = await send(withBase(`/v1/assets/${assetId}/projects`)!, {
    credentials: 'include',
    signal,
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as AssetProjectUsage[]
}

export type QuickFixCropSettingsPayload = {
  aspect_ratio?: number | string | null
  rotation?: number | null
}

export type QuickFixExposureSettingsPayload = {
  exposure?: number | null
  contrast?: number | null
  highlights?: number | null
  shadows?: number | null
}

export type QuickFixColorSettingsPayload = {
  temperature?: number | null
  tint?: number | null
}

export type QuickFixGrainSettingsPayload = {
  amount?: number | null
  size?: 'fine' | 'medium' | 'coarse'
  /** Grain that behaves like film. The fields below only count with it. */
  profile?: string | null
  /** From 0.5 to 2, times the size of the profile. */
  scale?: number | null
  roughness?: number | null
  format?: 'small' | 'medium' | 'large' | null
  color?: number | null
  shadows?: number | null
  midtones?: number | null
  highlights?: number | null
  /** Set once for each photo, up to 2^32 - 1. */
  seed?: number | null
}

type Place = [x: number, y: number]

/** How the corners were found. The renderer does not need it. */
export type PerspectiveGuides = {
  mode: 'vertical' | 'horizontal' | 'both' | 'auto'
  /** Up to four, in fractions of the upright photo. */
  lines: { from: Place; to: Place; direction: 'vertical' | 'horizontal' }[]
  /** From 0 to 1.2, where 1 is straight. */
  strength: number
  /** From -1 to 1. */
  aspect: number
}

/** A look over the own light and color, below the layers. */
export type LookStep = {
  id?: string | null
  name?: string | null
  /** From 0 to 1. */
  strength: number
  /** Those of a layer, and `lut`, `grain` and `vignette`. */
  adjustments: Record<string, unknown>
}

export type QuickFixGeometrySettingsPayload = {
  vertical?: number | null
  horizontal?: number | null
  /** The places of the upright photo that become the corners, clockwise from the top left. */
  corners?: [Place, Place, Place, Place] | null
  guides?: PerspectiveGuides | null
}

export type QuickFixAdjustmentsPayload = {
  /** Camera profile of a RAW photo. */
  profile?: string | null
  crop?: QuickFixCropSettingsPayload | null
  exposure?: QuickFixExposureSettingsPayload | null
  color?: QuickFixColorSettingsPayload | null
  grain?: QuickFixGrainSettingsPayload | null
  geometry?: QuickFixGeometrySettingsPayload | null
  // New v0.3.0
  curves?: any | null // Simplified for shared type, ideally strict
  hsl?: any | null
  splitToning?: any | null
  levels?: any | null
  pointColors?: any[] | null
  blackWhite?: any | null
  colorGrading?: any | null
  texture?: any | null
  defringe?: any | null
  vignette?: any | null
  sharpen?: any | null
  clarity?: any | null
  dehaze?: any | null
  denoise?: any | null
  distortion?: any | null
  layers?: any[] | null
  retouch?: any[] | null
  look?: LookStep | null
}

export type EditsToSave = {
  assetId: string
  adjustments: Record<string, unknown>
  /** For edits that could not be sent at once. They do not replace what is newer. */
  ageSeconds?: number
}

export type SavedEdits = {
  items: AssetListItem[]
  refused: { asset_id: string; reason: string }[]
}

/**
 * The server keeps these if they are not mentioned, as older pages do not know them. Without
 * `look`, it also keeps the perspective and the profile of the grain.
 */
const REMOVED = {
  film: null,
  layers: [],
  retouch: [],
  lut: null,
  ownProfile: null,
  calibration: null,
  neutral: null,
  look: null,
}

/** Saves the edits of up to 100 photos. One that is refused does not hold up the others. */
export const saveManyEdits = (projectId: string, items: EditsToSave[], init?: RequestInit) =>
  request<SavedEdits>(`/v1/projects/${projectId}/assets/quick-fix:batch`, {
    ...init,
    method: 'POST',
    body: JSON.stringify({
      items: items.map(({ assetId, adjustments, ageSeconds }) => ({
        asset_id: assetId,
        adjustments: { ...REMOVED, ...adjustments },
        age_seconds: ageSeconds,
      })),
    }),
  })

/** Values that suit a photo. A part is missing if there is nothing to go by. */
export type SuggestedAdjustments = {
  exposure?: { exposure: number; contrast: number; highlights: number; shadows: number }
  color?: { temperature: number; tint: number }
  /** Upright edges run together, as the camera looked up or down. Older servers do not say it. */
  converging?: boolean
  /** Straightens the photo without empty corners. */
  crop?: {
    rotation: number
    rect: { x: number; y: number; width: number; height: number }
  }
}

/** Analyses up to 100 photos. Those that cannot be read are missing in the answer. */
export async function suggestAdjustments(
  projectId: string,
  assetIds: string[]
): Promise<Record<string, SuggestedAdjustments>> {
  const res = await send(withBase(`/v1/projects/${projectId}/assets/suggested-adjustments`)!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ asset_ids: assetIds }),
  })
  if (!res.ok) {
    throw await errorFrom(res)
  }
  return (await res.json()) as Record<string, SuggestedAdjustments>
}

type Rgb = [number, number, number]
/** Values that develop a scan of film. `black` and `white` are those of the scan. */
export type FilmStart = {
  kind: 'color' | 'bw' | 'slide'
  black: Rgb
  white: Rgb
  brightness: number
  temperature: number
  tint: number
}
/** With the picture in the scan, without the holder and the edge of the film. */
export type FilmAnalysis = FilmStart & { crop: SuggestedAdjustments['crop'] | null }

/** Values that develop up to 100 scans of film. Those that cannot be read are missing. */
export async function analyzeFilm(
  projectId: string,
  assetIds: string[],
  kind: FilmStart['kind'] | null
): Promise<Record<string, FilmAnalysis>> {
  const res = await send(withBase(`/v1/projects/${projectId}/assets/film-analysis`)!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ asset_ids: assetIds, kind }),
  })
  if (!res.ok) throw await errorFrom(res)
  return (await res.json()) as Record<string, FilmAnalysis>
}

/** A part of a photo in full size as a JPEG. All but `photo_width` are fractions. */
export async function fetchPhotoPart(
  assetId: string,
  part: {
    x: number
    y: number
    width: number
    height: number
    photo_width: number
    adjustments: object | null
  },
  signal: AbortSignal
): Promise<Blob> {
  const res = await send(requireBase(`/v1/assets/${assetId}/region`), {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(part),
    signal,
  })
  if (!res.ok) throw await errorFrom(res)
  return res.blob()
}
