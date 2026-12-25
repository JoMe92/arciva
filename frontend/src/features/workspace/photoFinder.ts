import { useCallback, useMemo, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchImageHubMatches, type ImageHubAssetFilters } from '../../shared/api/hub'
import type { PhotoOrder } from '../../shared/api/assets'
import { storedPhotoOrder, storePhotoOrder } from '../../shared/photoOrder'
import { useMeaningSearch } from '../ai/useMeaningSearch'
import { useDebouncedValue } from '../hub/hooks'
import type { Photo } from './types'
import { LOCALE } from '../../shared/language'
import { t } from '../../shared/i18n'

export const PHOTO_ORDERS: { value: PhotoOrder; label: string }[] = [
  { value: 'newest', label: t('Newest first') },
  { value: 'oldest', label: t('Oldest first') },
  { value: 'added', label: t('Last added first') },
  { value: 'name', label: t('File name') },
]

const MONTH = new Intl.DateTimeFormat(LOCALE, { year: 'numeric', month: 'long' })

export function photoMonth(photo: Photo) {
  const date = photo.capturedAt ?? photo.uploadedAt ?? photo.date
  return date ? MONTH.format(new Date(date)) : t('Unknown date')
}

/** While the search by meaning has no answer. Without matches, all photos would be shown. */
const NOTHING: ReadonlySet<string> = new Set()

/** Order, search, camera and lens of the photos in a project. The server knows them best. */
export function usePhotoFinder(projectId: string | undefined, photos: Photo[]) {
  const [order, setOrderState] = useState(storedPhotoOrder)
  const [orderFailed, setOrderFailed] = useState(false)
  const [search, setSearch] = useState('')
  const [camera, setCamera] = useState('')
  const [lens, setLens] = useState('')
  const words = useDebouncedValue(search, 250).trim()
  // Set below, as the search by meaning decides whether words are searched.
  const [noneFor, setNoneFor] = useState('')
  const meaning = useMeaningSearch(search, projectId, noneFor !== search.trim() || !noneFor)

  const filters: ImageHubAssetFilters = {}
  // The other conditions still count.
  if (words && !meaning.active) filters.search = words
  if (camera) filters.cameras = [camera]
  if (lens) filters.lenses = [lens]
  const active = Object.keys(filters).length > 0
  const query = active ? JSON.stringify(filters) : ''

  const readyCount = useMemo(
    () => photos.filter((photo) => photo.status === 'READY').length,
    [photos]
  )
  const { data, isError, isPlaceholderData } = useQuery({
    // The server finds photos once they are processed.
    queryKey: ['project-matches', projectId, query, readyCount],
    queryFn: () => fetchImageHubMatches(projectId!, filters),
    enabled: active && Boolean(projectId),
    placeholderData: keepPreviousData,
    retry: 1,
  })
  const none = Boolean(words && !meaning.active && data && !data.length && !isPlaceholderData)
  if (none && noneFor !== words) setNoneFor(words)
  const { photos: found, unanswered } = meaning
  const matches = useMemo<ReadonlySet<string> | null>(() => {
    if (unanswered) return NOTHING
    const matching = active && data ? new Set(data) : null
    if (!found) return matching
    return new Set(matching ? found.filter((id) => matching.has(id)) : found)
  }, [active, data, found, unanswered])
  /** Places of the photos, the best first. */
  const ranks = useMemo(
    () => (found ? new Map(found.map((id, place) => [id, place])) : null),
    [found]
  )

  const setOrder = useCallback((next: PhotoOrder, failed = false) => {
    storePhotoOrder(next)
    setOrderState(next)
    setOrderFailed(failed)
  }, [])
  /** Goes back to the order that is shown, because the chosen one was not available. */
  const rejectOrder = useCallback((shown: PhotoOrder) => setOrder(shown, true), [setOrder])

  const reset = useCallback(() => {
    setSearch('')
    setCamera('')
    setLens('')
  }, [])

  return {
    projectId,
    order,
    setOrder,
    rejectOrder,
    orderFailed,
    search,
    setSearch,
    camera,
    setCamera,
    lens,
    setLens,
    /** Ids of the matching photos, or null without a search. */
    matches,
    meaning,
    ranks,
    /** Results from before still count if only asking again fails. */
    failed: active && isError && !data,
    activeCount: (search.trim() ? 1 : 0) + (camera ? 1 : 0) + (lens ? 1 : 0),
    /** Changes with everything that puts other photos at the start of the list. */
    listKey: `${order} ${query} ${ranks ? search.trim() : ''}`,
    reset,
  }
}

export type PhotoFinder = ReturnType<typeof usePhotoFinder>
