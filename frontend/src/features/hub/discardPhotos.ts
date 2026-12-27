import { useCallback } from 'react'
import {
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import type { ImageHubAsset, ImageHubAssetFilters, ImageHubAssetsPage } from '../../shared/api/hub'
import { useKeepPhotos } from '../../shared/hooks/useKeepPhotos'
import { openDiscard } from '../ai/discard'
import { refreshLibrary } from './libraryUpdates'
import { changedPhoto } from './lightPhotos'
import { withoutAssets } from './utils'

/** Whether the AI suggests to delete the photo, and the user has not decided anywhere. */
export const suggestsDiscard = (asset: ImageHubAsset): boolean =>
  openDiscard({
    aiDiscard: asset.ai_discard,
    rating: asset.rating,
    picked: asset.projects?.some(({ metadata_state }) => metadata_state?.picked),
    rejected: asset.projects?.some(({ metadata_state }) => metadata_state?.rejected),
  })

/** All lists of the library without a suggestion for these photos. */
export async function endSuggestions(queryClient: QueryClient, ids: string[]) {
  const kept = new Set(ids)
  // A list that is still loading would bring the suggestions back.
  await queryClient.cancelQueries({ queryKey: ['imagehub-assets'] })
  const lists = queryClient.getQueriesData<InfiniteData<ImageHubAssetsPage>>({
    queryKey: ['imagehub-assets'],
  })
  const changed: [QueryKey, unknown, unknown][] = []
  for (const [key, data] of lists) {
    if (!data) continue
    const filters = key[2] as ImageHubAssetFilters | undefined
    const shown = queryClient.setQueryData(
      key,
      filters?.aiDiscards
        ? withoutAssets(data, kept)
        : {
            ...data,
            pages: data.pages.map((page) => ({
              ...page,
              assets: page.assets.map((asset) =>
                kept.has(asset.asset_id)
                  ? changedPhoto(asset, (known) => ({ ...known, ai_discard: false }))
                  : asset
              ),
            })),
          }
    )
    changed.push([key, data, shown])
  }
  return () => {
    for (const [key, data, shown] of changed)
      if (queryClient.getQueryData(key) === shown) queryClient.setQueryData(key, data)
  }
}

/** "Keep" for photos of the library. */
export function useKeepInLibrary(notify: Parameters<typeof useKeepPhotos>[0]['notify']) {
  const queryClient = useQueryClient()
  const show = useCallback((ids: string[]) => endSuggestions(queryClient, ids), [queryClient])
  const refresh = useCallback((ids: string[]) => refreshLibrary(queryClient, ids), [queryClient])
  return useKeepPhotos({ show, refresh, notify })
}
