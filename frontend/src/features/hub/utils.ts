import type { InfiniteData } from '@tanstack/react-query'
import { captureTime } from '../../shared/captureTime'
import type {
  ImageHubAsset,
  ImageHubAssetFilters,
  ImageHubAssetsPage,
  TurnedPhoto,
} from '../../shared/api/hub'
import { changedPhoto, isUnknown, renamedPhoto } from './lightPhotos'
import type { HubFilterState, HubTile, ImgType } from './types'
import { formatCount, formatDate, formatMonthYear } from '../../shared/format'
import { t } from '../../shared/i18n'
import { countPhotos, knownCountLabel } from '../../shared/countPhotos'

export function createDefaultFilters(): HubFilterState {
  return {
    types: new Set<ImgType>(),
    rating: 0,
    label: 'Any',
  }
}

/** Moved: `shared/format.ts`. Import it from there in new code. */
export { formatCount }

export const countLabel = countPhotos
export { knownCountLabel }

export function buildFilters(
  filters: HubFilterState,
  searchTerm: string
): ImageHubAssetFilters | undefined {
  const payload: ImageHubAssetFilters = {}
  if (filters.types.size) {
    payload.types = Array.from(filters.types)
  }
  if (filters.rating > 0) {
    payload.ratings = [filters.rating]
  }
  if (filters.feedback) payload.feedback = filters.feedback
  if (filters.label !== 'Any') {
    payload.labels = [filters.label]
  }
  if (filters.camera) payload.cameras = [filters.camera]
  if (filters.lens) payload.lenses = [filters.lens]
  if (filters.things?.length) payload.things = filters.things
  if (filters.subjects?.length) payload.subjects = filters.subjects
  if (filters.dateFrom) payload.dateFrom = filters.dateFrom
  if (filters.dateTo) payload.dateTo = filters.dateTo
  if (filters.aiPicks) payload.aiPicks = true
  if (filters.aiDiscards) payload.aiDiscards = true
  if (filters.origin) payload.origin = filters.origin
  if (filters.source) payload.source = filters.source
  if (filters.area) payload.area = filters.area
  if (searchTerm.trim()) payload.search = searchTerm.trim()
  return Object.keys(payload).length ? payload : undefined
}

export const ALBUMS_KEY = ['smart-albums']

/** The settings of the filters for an album, whose search is separate. */
export function filtersOfAlbum(album: ImageHubAssetFilters): HubFilterState {
  return {
    ...createDefaultFilters(),
    types: new Set(album.types),
    rating: album.ratings?.length ? Math.min(...album.ratings) : 0,
    feedback: album.feedback,
    label: album.labels?.[0] ?? 'Any',
    camera: album.cameras?.[0],
    lens: album.lenses?.[0],
    things: album.things,
    subjects: album.subjects,
    dateFrom: album.dateFrom,
    dateTo: album.dateTo,
    aiPicks: album.aiPicks,
    aiDiscards: album.aiDiscards,
    origin: album.origin,
    source: album.source,
    area: album.area,
  }
}

export function sameFilters(a?: ImageHubAssetFilters, b?: ImageHubAssetFilters): boolean {
  const text = (filters: ImageHubAssetFilters = {}) =>
    JSON.stringify(
      Object.entries(filters)
        .map(([key, value]) => [
          key,
          Array.isArray(value)
            ? [...value].sort()
            : key === 'area' || key === 'feedback'
              ? Object.entries(value ?? {})
                  .filter(([, v]) => v !== false && v !== undefined)
                  .sort()
              : value,
        ])
        .sort(([x], [y]) => (String(x) < String(y) ? -1 : 1))
    )
  return text(a) === text(b)
}

/** Single photos need the list of IDs only for an action or a visible tile. */
class SingleTile implements HubTile {
  readonly id: string
  readonly isPaired = false

  constructor(readonly primary: ImageHubAsset) {
    this.id = primary.asset_id
  }

  get assetIds() {
    return [this.id]
  }
}

export function groupAssetsByPair(assets: ImageHubAsset[]): HubTile[] {
  return groupLibraryPages([{ assets }]).tiles
}

/**
 * Keep the positions we need to recognise duplicates across pages. Both files of a
 * pair lead to its tile, even when the second arrives with a later page.
 */
export function groupLibraryPages(pages: Pick<ImageHubAssetsPage, 'assets'>[], serverOnly = false) {
  const tiles: HubTile[] = []
  const positions = new Map<string, number>()
  let leftOut = 0
  for (const { assets } of pages) {
    for (const asset of assets) {
      if (serverOnly && asset.on_phone) {
        leftOut++
        continue
      }
      const id = asset.asset_id
      if (positions.has(id)) continue
      if (!asset.is_paired || !asset.pair_id) {
        positions.set(id, tiles.length)
        tiles.push(new SingleTile(asset))
        continue
      }
      const pair = `pair-${asset.pair_id}`
      const position = positions.get(pair)
      if (position === undefined) {
        positions.set(id, tiles.length)
        positions.set(pair, tiles.length)
        tiles.push({ id: pair, primary: asset, assetIds: [id], isPaired: true })
        continue
      }
      positions.set(id, position)
      const tile = tiles[position]
      tile.assetIds.push(id)
      if (tile.secondary) continue
      if (asset.type === 'JPEG' && tile.primary.type === 'RAW') {
        tile.secondary = tile.primary
        tile.primary = asset
      } else {
        tile.secondary = asset
      }
    }
  }
  return { tiles, positions, leftOut }
}

/** Filtering out server photos changes the positions in the viewer as well. */
export function tilePositions(tiles: HubTile[]): Map<string, number> {
  const positions = new Map<string, number>()
  tiles.forEach((tile, index) => {
    positions.set(tile.id, index)
    if (tile.isPaired) for (const id of tile.assetIds) positions.set(id, index)
  })
  return positions
}

/** Count both files of a pair without passing the entire selection as arguments. */
export function countOnPhone(tiles: HubTile[]): number {
  let count = 0
  for (const { primary, secondary } of tiles) {
    if (primary.on_phone) count++
    if (secondary?.on_phone) count++
  }
  return count
}

/** Loaded pages of the library without the given photos. */
export function withoutAssets(
  data: InfiniteData<ImageHubAssetsPage>,
  ids: Set<string>
): InfiniteData<ImageHubAssetsPage> {
  // An optimistic deletion would change every position after the missing file.
  // Refresh from the server with the next revision when the action finishes.
  if (data.pages[0]?.window_revision) return data
  const pages = data.pages.map((page) => ({
    ...page,
    assets: page.assets.filter((asset) => !ids.has(asset.asset_id)),
  }))
  const removed = data.pages.reduce(
    (count, page, index) => count + page.assets.length - pages[index].assets.length,
    0
  )
  return { ...data, pages: pages.map((page) => ({ ...page, total: page.total - removed })) }
}

/** The tile after the ID of one of its photos has changed. */
export function withPhotoId(tile: HubTile, from: string, to: string): HubTile {
  if (!tile.assetIds.includes(from)) return tile
  const follow = (photo: ImageHubAsset) =>
    photo.asset_id === from ? renamedPhoto(photo, to) : photo
  return {
    ...tile,
    id: tile.id === from ? to : tile.id,
    assetIds: tile.assetIds.map((id) => (id === from ? to : id)),
    primary: follow(tile.primary),
    secondary: tile.secondary && follow(tile.secondary),
  }
}

/** Loaded pages of the library after the ID of a photo has changed. */
export function withPhotoIds(
  data: InfiniteData<ImageHubAssetsPage>,
  from: string,
  to: string
): InfiniteData<ImageHubAssetsPage> {
  const has = (id: string) =>
    data.pages.some(({ assets }) => assets.some(({ asset_id }) => asset_id === id))
  if (!has(from)) return data
  // The server had the same file already, and so two photos became one.
  if (has(to)) return withoutAssets(data, new Set([from]))
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      assets: page.assets.map((asset) =>
        asset.asset_id === from ? renamedPhoto(asset, to) : asset
      ),
    })),
  }
}

/** Loaded pages of the library after photos were added to a project. */
export function withProject(
  data: InfiniteData<ImageHubAssetsPage>,
  ids: Set<string>,
  project: { id: string; title: string }
): InfiniteData<ImageHubAssetsPage> {
  const added = {
    project_id: project.id,
    title: project.title,
    linked_at: new Date().toISOString(),
  }
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      assets: page.assets.map((asset) =>
        ids.has(asset.asset_id)
          ? changedPhoto(asset, (known) => ({
              ...known,
              projects: [...(known.projects ?? []), added],
            }))
          : asset
      ),
    })),
  }
}

/** Loaded pages of the library with the new pictures of photos that were turned. */
export function withTurned(
  data: InfiniteData<ImageHubAssetsPage>,
  turned: TurnedPhoto[]
): InfiniteData<ImageHubAssetsPage> {
  const byId = new Map(turned.map((photo) => [photo.asset_id, photo]))
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      assets: page.assets.map((asset) => {
        const photo = byId.get(asset.asset_id)
        return photo ? changedPhoto(asset, (known) => ({ ...known, ...photo })) : asset
      }),
    })),
  }
}

export function hasProjectEdits(project: NonNullable<ImageHubAsset['projects']>[number]) {
  return Object.values(project.metadata_state?.edits ?? {}).some(Boolean)
}

/** Whether the photo has edits in the project it was added to last, or may have some. */
export function hasLatestEdits(asset: ImageHubAsset): boolean {
  if (isUnknown(asset)) return true
  const latest = asset.projects?.reduce(
    (last, project) =>
      Date.parse(project.linked_at) > Date.parse(last.linked_at) ? project : last,
    asset.projects[0]
  )
  return latest ? hasProjectEdits(latest) : false
}

/** Whether the photo is in a project, or may be in one. */
export const mayHaveProjects = (asset: ImageHubAsset) =>
  isUnknown(asset) || Boolean(asset.projects?.length)

/** Photos of the tile that a project does not contain yet. */
export function photosNotInProject(tile: HubTile, projectId?: string | null): ImageHubAsset[] {
  const photos = tile.secondary ? [tile.primary, tile.secondary] : [tile.primary]
  if (!projectId) return photos
  return photos.filter(
    (photo) => !photo.projects?.some((project) => project.project_id === projectId)
  )
}

/** Capture date, or the import date for photos without one. */
export const photoDate = (asset: ImageHubAsset) => captureTime(asset.taken_at) ?? asset.created_at

export function photoDateLabel(asset: ImageHubAsset): string {
  const date = photoDate(asset)
  return date ? formatDate(date) : t('Unknown date')
}
