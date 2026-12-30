import type { AiState } from '../../shared/api/ai'
import { useCallback, useRef } from 'react'
import {
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
} from '@tanstack/react-query'
import { captureTime } from '../../shared/captureTime'
import {
  fetchImageHubAssets,
  fetchLibraryChanges,
  type FetchImageHubAssetsParams,
  type ImageHubAsset,
  type ImageHubAssetFilters,
  type ImageHubAssetsPage,
  type LibraryChanges,
} from '../../shared/api/hub'
import { NO_CONNECTION } from '../../shared/api/send'
import { useChanges, type AboutChanges } from '../../shared/hooks/useChanges'
import { PROCESSING_KEY, type ProcessingState } from '../../shared/api/processing'
import { AI_KEY, useAi } from '../ai/useAi'
import { useImporting } from './importPhotos'
import { LightPhoto } from './lightPhotos'

type Pages = InfiniteData<ImageHubAssetsPage>
type Source = Pick<
  FetchImageHubAssetsParams,
  'mode' | 'projectId' | 'year' | 'month' | 'day' | 'folder' | 'sort'
>

/** More are loaded faster with the whole list. */
const MAX_IDS = 400
/** They are part of the address, whose length is limited. */
const IDS_PER_REQUEST = 100
/** Counts and covers take the server longer than photos. */
const OVERVIEW_MS = 20_000

const LISTS = ['imagehub-assets']
const OVERVIEWS = /^(ai-suggestions$|imagehub-(?!assets)|project-matches|projects$)/

/** Higher comes first. The server sorts by the same. */
function sortValue(asset: ImageHubAsset, { mode, projectId }: Source): number {
  const link = asset.projects?.find((project) => project.project_id === projectId)
  const time =
    mode === 'project' ? link?.linked_at : (captureTime(asset.taken_at) ?? asset.created_at)
  return time ? Date.parse(time) : 0
}

/** Two sorted lists as one. The first one may be very long, so most of it is only copied. */
function mergeSorted<T>(long: T[], short: T[], compare: (a: T, b: T) => number): T[] {
  const merged: T[] = []
  let copied = 0
  for (const item of short) {
    let start = copied
    let end = long.length
    while (start < end) {
      const middle = (start + end) >> 1
      if (compare(long[middle], item) > 0) end = middle
      else start = middle + 1
    }
    for (; copied < start; copied += 1) merged.push(long[copied])
    merged.push(item)
  }
  return merged.concat(long.slice(copied))
}

/**
 * Loaded pages with the present state of the photos `ids`. `found` has those of them that
 * belong to the list.
 */
export function withChanged(
  data: Pages,
  ids: ReadonlySet<string>,
  found: ImageHubAsset[],
  source: Source,
  /** The list has an order of its own, which new photos do not change. */
  keepOrder = false
): Pages {
  const news = new Map(found.map((asset) => [asset.asset_id, asset]))
  let removed = 0
  const pages = data.pages.map((page) => {
    // The library may have hundreds of thousands of photos, of which only a few changed.
    const assets: ImageHubAsset[] = []
    for (const asset of page.assets) {
      if (!ids.has(asset.asset_id)) {
        assets.push(asset)
        continue
      }
      const next = news.get(asset.asset_id)
      if (next && (keepOrder || sortValue(next, source) === sortValue(asset, source))) {
        news.delete(asset.asset_id)
        assets.push(next)
      } else removed += 1
    }
    return { ...page, assets }
  })

  let added = 0
  const last = pages[pages.length - 1]
  const compare = (a: ImageHubAsset, b: ImageHubAsset) =>
    sortValue(b, source) - sortValue(a, source) || (a.asset_id < b.asset_id ? -1 : 1)
  if (!keepOrder && last) {
    const perPage = new Map<(typeof pages)[number], ImageHubAsset[]>()
    for (const asset of news.values()) {
      const page = pages.find(
        ({ assets }) => assets.length && compare(asset, assets[assets.length - 1]) < 0
      )
      // Otherwise it follows with a page that is not loaded yet.
      if (!page && last.next_cursor) continue
      added += 1
      perPage.set(page ?? last, [...(perPage.get(page ?? last) ?? []), asset])
    }
    for (const [page, assets] of perPage)
      page.assets = mergeSorted(page.assets, assets.sort(compare), compare)
  }

  // The cursor is the number of photos that were listed.
  const loaded = pages.reduce((count, page) => count + page.assets.length, 0)
  if (last?.next_cursor) last.next_cursor = String(loaded)
  const total = Math.max((pages[0]?.total ?? 0) + added - removed, loaded)
  return { ...data, pages: pages.map((page) => ({ ...page, total })) }
}

async function load(ids: string[], source: Source, filters?: ImageHubAssetFilters) {
  const parts = []
  for (let start = 0; start < ids.length; start += IDS_PER_REQUEST)
    parts.push(ids.slice(start, start + IDS_PER_REQUEST))
  const pages = await Promise.all(
    parts.map((part) =>
      fetchImageHubAssets({ ...source, limit: part.length, filters: { ...filters, ids: part } })
    )
  )
  const found = pages.flatMap((page) => page.assets)
  // Those that nobody can ask for now are not gone.
  if (found.length < ids.length && pages.some((page) => page.server_missing))
    throw new Error(NO_CONNECTION)
  return found
}

const hasLightPhotos = (data: Pages) =>
  data.pages.some(({ assets }) => assets.at(-1) instanceof LightPhoto)

function allListed(data: Pages, photos: ImageHubAsset[]): boolean {
  const missing = new Set(photos.map((photo) => photo.asset_id))
  for (const page of data.pages) for (const asset of page.assets) missing.delete(asset.asset_id)
  return !missing.size
}

/**
 * Brings changed photos into the lists of the library that are open. The others are loaded
 * when they are opened again. Resolves to false if a list was being loaded.
 */
export async function updateLists(
  queryClient: QueryClient,
  ids: string[],
  revision?: string
): Promise<boolean> {
  if (!ids.length) return true
  if (ids.length > MAX_IDS) {
    void queryClient.invalidateQueries({ queryKey: LISTS })
    return true
  }
  void queryClient.invalidateQueries({ queryKey: LISTS, type: 'inactive', refetchType: 'none' })
  const lists = queryClient.getQueryCache().findAll({ queryKey: LISTS, type: 'active' })
  const done = await Promise.all(
    lists.map(async (list) => {
      const before = list.state.data as Pages | undefined
      if (list.state.fetchStatus !== 'idle') return false
      if (!before) return true
      const [, source, filters] = list.queryKey as [string, Source, ImageHubAssetFilters?]
      const order = before.pages[0]?.window_revision
      if (order) {
        if (order === revision) {
          // A rating or a finished preview cannot move another photo. Only look
          // up changed IDs that still have a place in a loaded window.
          const listed = new Set(
            before.pages.flatMap(({ assets }) => assets.map((p) => p.asset_id))
          )
          const wanted = ids.filter((id) => listed.has(id))
          if (!wanted.length) return true
          const found = await load(wanted, source)
          if (list.state.fetchStatus !== 'idle' || list.state.data !== before) return false
          const byId = new Map(found.map((asset) => [asset.asset_id, asset]))
          if (byId.size === wanted.length && !found.some((asset) => asset.is_paired)) {
            queryClient.setQueryData(list.queryKey, {
              ...before,
              pages: before.pages.map((page) => ({
                ...page,
                assets: page.assets.map((photo) => byId.get(photo.asset_id) ?? photo),
              })),
            })
            return true
          }
        }
        // A changed position outside the loaded rows can move every window.
        void queryClient.invalidateQueries({ queryKey: list.queryKey, exact: true })
        return true
      }
      const only = filters?.ids && new Set(filters.ids)
      const wanted = only ? ids.filter((id) => only.has(id)) : ids
      if (!wanted.length) return true
      const found = await load(wanted, source, filters)
      const ordered = !source.sort && (source.mode !== 'project' || !hasLightPhotos(before))
      // Another date leads to another place.
      if (!ordered && (source.sort === 'oldest' || !allListed(before, found))) {
        // Only the server knows their place in another order, or among photos without a date of being added.
        void queryClient.invalidateQueries({ queryKey: list.queryKey, exact: true })
        return true
      }
      // A page that arrived or a photo that was removed meanwhile must not get lost.
      if (list.state.fetchStatus !== 'idle' || list.state.data !== before) return false
      queryClient.setQueryData(
        list.queryKey,
        withChanged(before, new Set(wanted), found, source, Boolean(only) || !ordered)
      )
      return true
    })
  )
  return done.every(Boolean)
}

/** After the user changed these photos. Without ids, everything is loaded again. */
export async function refreshLibrary(queryClient: QueryClient, ids?: string[]) {
  void queryClient.invalidateQueries({
    predicate: ({ queryKey }) =>
      /^(asset-detail|trash)$/.test(String(queryKey[0])) || OVERVIEWS.test(String(queryKey[0])),
  })
  const updated = ids && (await updateLists(queryClient, ids).catch(() => false))
  if (!updated) void queryClient.invalidateQueries({ queryKey: LISTS })
}

/**
 * Brings imported, developed and analyzed photos to all pages.
 *
 * The answer also has how far the import and the assistant are, so that nothing else has
 * to ask regularly.
 */
export function LibraryUpdates() {
  const queryClient = useQueryClient()
  const importing = useImporting()
  const analyzing = Boolean(useAi().data?.waiting)
  // Also from other windows and devices. `ImportStatus` asks for the first answer.
  const { data: server } = useQuery<ProcessingState>({ queryKey: PROCESSING_KEY, enabled: false })
  const arriving = Boolean(server?.uploading)
  const overviews = useRef({ outdated: false, at: 0 })

  const apply = useCallback(
    async (answer: LibraryChanges, { finished }: AboutChanges) => {
      const { complete, ids } = answer
      queryClient.setQueryData(PROCESSING_KEY, answer.import_state)
      if (answer.ai) {
        const current = queryClient.getQueryData<AiState>(AI_KEY)
        // A poll can outlive a program change. Confirm conflicts with the account,
        // since another device may also have changed the selection.
        if (current && current.program_id !== answer.ai.program_id) {
          void queryClient.invalidateQueries({ queryKey: AI_KEY, exact: true })
        } else {
          queryClient.setQueryData(AI_KEY, answer.ai)
        }
      }
      if (!complete) {
        await refreshLibrary(queryClient)
        return true
      }
      if (ids.length && !(await updateLists(queryClient, ids, answer.window_revision))) return false
      const changed = new Set(ids)
      if (changed.size)
        void queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === 'asset-detail' && changed.has(String(queryKey[1])),
        })
      const state = overviews.current
      state.outdated ||= changed.size > 0
      if (state.outdated && (finished || performance.now() - state.at > OVERVIEW_MS)) {
        overviews.current = { outdated: false, at: performance.now() }
        void queryClient.invalidateQueries({
          predicate: ({ queryKey }) => OVERVIEWS.test(String(queryKey[0])),
        })
      }
      // Its years and months have numbers, which only the server knows.
      if (finished)
        void queryClient.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey[0] === LISTS[0] && (queryKey[1] as Source).mode === 'date',
        })
      return true
    },
    [queryClient]
  )
  useChanges(fetchLibraryChanges, apply, importing || analyzing || arriving)
  return null
}
