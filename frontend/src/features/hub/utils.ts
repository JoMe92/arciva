import type { InfiniteData } from '@tanstack/react-query'
import { captureTime } from '../../shared/captureTime'
import type {
  ImageHubAsset,
  ImageHubAssetFilters,
  ImageHubAssetsPage,
  MapArea,
  TurnedPhoto,
} from '../../shared/api/hub'
import { changedPhoto, isUnknown, renamedPhoto } from './lightPhotos'
import type { HubFilterState, HubTile, ImgType } from './types'
import { LOCALE, fixed } from '../../shared/language'
import { t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'

export function createDefaultFilters(): HubFilterState {
  return {
    types: new Set<ImgType>(),
    rating: 0,
    label: 'Any',
  }
}

export function formatCount(count: number) {
  if (count >= 1000) return `${fixed(count / 1000, 1)}k`
  return String(count)
}

export const countLabel = countPhotos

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
    label: album.labels?.[0] ?? 'Any',
    camera: album.cameras?.[0],
    lens: album.lenses?.[0],
    things: album.things,
    subjects: album.subjects,
    dateFrom: album.dateFrom,
    dateTo: album.dateTo,
    aiPicks: album.aiPicks,
    origin: album.origin,
    source: album.source,
    area: album.area,
  }
}

const AREA_SIDES = ['south', 'west', 'north', 'east'] as const

export function sameFilters(a?: ImageHubAssetFilters, b?: ImageHubAssetFilters): boolean {
  const text = (filters: ImageHubAssetFilters = {}) =>
    JSON.stringify(
      Object.entries(filters)
        .map(([key, value]) => [
          key,
          Array.isArray(value)
            ? [...value].sort()
            : key === 'area'
              ? AREA_SIDES.map((side) => (value as MapArea)[side])
              : value,
        ])
        .sort(([x], [y]) => (String(x) < String(y) ? -1 : 1))
    )
  return text(a) === text(b)
}

export function groupAssetsByPair(assets: ImageHubAsset[]): HubTile[] {
  const pairMap = new Map<string, HubTile>()
  const orderedTiles: HubTile[] = []
  // A photo that was added while the pages were loaded moves one to the next page.
  const seen = new Set<string>()
  assets.forEach((asset) => {
    if (seen.has(asset.asset_id)) return
    seen.add(asset.asset_id)
    if (asset.is_paired && asset.pair_id) {
      let tile = pairMap.get(asset.pair_id)
      if (!tile) {
        tile = {
          id: `pair-${asset.pair_id}`,
          primary: asset,
          assetIds: [asset.asset_id],
          isPaired: true,
        }
        pairMap.set(asset.pair_id, tile)
        orderedTiles.push(tile)
      } else {
        tile.assetIds.push(asset.asset_id)
        if (!tile.secondary) {
          if (asset.type === 'JPEG' && tile.primary.type === 'RAW') {
            tile.secondary = tile.primary
            tile.primary = asset
          } else {
            tile.secondary = asset
          }
        }
      }
    } else {
      orderedTiles.push({
        id: asset.asset_id,
        primary: asset,
        assetIds: [asset.asset_id],
        isPaired: false,
      })
    }
  })
  return orderedTiles
}

/** Loaded pages of the library without the given photos. */
export function withoutAssets(
  data: InfiniteData<ImageHubAssetsPage>,
  ids: Set<string>
): InfiniteData<ImageHubAssetsPage> {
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

/** Whether the photo has edits in the project it was added to last, or may have some. */
export function hasLatestEdits(asset: ImageHubAsset): boolean {
  if (isUnknown(asset)) return true
  const latest = asset.projects?.reduce(
    (last, project) =>
      Date.parse(project.linked_at) > Date.parse(last.linked_at) ? project : last,
    asset.projects[0]
  )
  return Object.values(latest?.metadata_state?.edits ?? {}).some(Boolean)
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

export const TILE_DATE_FORMAT = new Intl.DateTimeFormat(LOCALE, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const MONTH_FORMAT = new Intl.DateTimeFormat(LOCALE, { year: 'numeric', month: 'long' })

/** Capture date, or the import date for photos without one. */
export function photoDateLabel(asset: ImageHubAsset, format = TILE_DATE_FORMAT): string {
  const date = captureTime(asset.taken_at) ?? asset.created_at
  return date ? format.format(new Date(date)) : t('Unknown date')
}

export const photoMonthLabel = (asset: ImageHubAsset) => photoDateLabel(asset, MONTH_FORMAT)
