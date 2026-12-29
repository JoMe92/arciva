import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import { useQueryClient, type InfiniteData } from '@tanstack/react-query'
import {
  fetchCompactPhotos,
  fetchLibraryWindow,
  type ImageHubAssetsPage,
  type LibraryWindow,
} from '../../shared/api/hub'
import type { GridPlace } from '../../shared/gridPlace'
import { useSteady } from '../../shared/hooks/useSteady'
import { unpackPhotos } from './lightPhotos'
import type { HubTile } from './types'

type Pages = InfiniteData<ImageHubAssetsPage>
type Range = { start: number; end: number }
const WINDOW = 128
const KEEP = 8

/** The map contains only loaded positions. There is no array with one slot per file. */
export function windowTiles(pages: ImageHubAssetsPage[]) {
  const byIndex = new Map<number, HubTile>()
  const positions = new Map<string, number>()
  for (const { start = 0, assets } of pages) {
    assets.forEach((primary, index) => {
      const id = primary.asset_id
      const position = start + index
      byIndex.set(position, { id, primary, assetIds: [id], isPaired: false })
      positions.set(id, position)
    })
  }
  const tiles = Array.from(byIndex.keys())
    .sort((a, b) => a - b)
    .map((index) => byIndex.get(index)!)
  return { tiles, positions, leftOut: 0, at: (index: number) => byIndex.get(index) }
}

type Loaded = ReturnType<typeof windowTiles>

export function addWindow(
  data: Pages,
  page: LibraryWindow,
  range: Range,
  selected?: ReadonlySet<string> | null
): Pages {
  const [first, ...others] = data.pages
  if (first.window_revision !== page.revision || first.total !== page.total) return data
  const windows = others.filter(({ start }) => start !== page.start)
  windows.push({ start: page.start, assets: page.assets, total: page.total })
  // Large screens can need more than the usual budget. Never evict a visible row.
  while (windows.length > KEEP) {
    const index = windows.findIndex(
      ({ start = 0, assets }) =>
        (start + assets.length <= range.start || start >= range.end) &&
        !assets.some((asset) => selected?.has(asset.asset_id))
    )
    if (index < 0) break
    windows.splice(index, 1)
  }
  const head = page.dates ? { ...first, dates: page.dates, stride: page.stride } : first
  return { pages: [head, ...windows], pageParams: [null, ...windows.map((p) => p.start)] }
}

function firstMissing(loaded: Loaded, picked: ReadonlySet<string>) {
  for (const id of picked) if (!loaded.positions.has(id)) return id
}

function destination(first: ImageHubAssetsPage, loaded: Loaded, range: Range) {
  const after = Math.min(range.end, first.total)
  const base = first.assets.length
  for (let i = Math.max(range.start, base); i < after; i++) {
    if (!loaded.at(i)) return base + Math.floor((i - base) / WINDOW) * WINDOW
  }
  // Bring the timeline and the next screen after the first page, while it is visible.
  return first.dates ? undefined : base
}

/** One request at a time. A jump cancels a previous destination, even on a slow link. */
export function useLibraryWindows(
  listKey: string,
  first: ImageHubAssetsPage | undefined,
  loaded: Loaded | undefined,
  openId: string | undefined,
  place: RefObject<GridPlace>,
  picked: ReadonlySet<string> | null
) {
  const client = useQueryClient()
  const key = useMemo(() => JSON.parse(listKey) as unknown[], [listKey])
  const revision = first?.window_revision
  const [failed, setFailed] = useState<string>()
  const [range, setRange] = useState<Range>({ start: 0, end: 0 })
  const load = useCallback((start: number, end: number) => setRange({ start, end }), [])
  const open = openId && loaded ? loaded.positions.get(openId) : undefined
  const needed = open === undefined ? range : { start: Math.max(0, open - 5), end: open + 6 }
  const [missing, setMissing] = useState<string>()
  const [restoreKey, setRestoreKey] = useState(0)
  const last = useRef<{ revision: string; id: string; index: number } | null>(null)
  useLayoutEffect(() => {
    const anchor = place.current.anchor
    if (!revision || !anchor || openId) {
      last.current = null
      return
    }
    // Preserve the ID from the previous revision until its new position arrives.
    if (last.current && last.current.revision !== revision && last.current.index === anchor.index)
      return
    const tile = loaded?.at(anchor.index)
    last.current = tile ? { revision, id: tile.id, index: anchor.index } : null
  }, [revision, loaded, place, range, openId])
  // A refresh can drop a window with selected photos. Find them by ID before
  // offering actions again. Never infer their new positions from old offsets.
  const unplaced = loaded && picked ? firstMissing(loaded, picked) : undefined
  // Reconfirm a large selection after a reset instead of walking the entire list
  // one window at a time, or silently offering actions on the remaining subset.
  const missingSelection = !!unplaced && (missing === unplaced || (picked?.size ?? 0) > WINDOW)
  const around = openId && open === undefined ? openId : missingSelection ? undefined : unplaced
  const target =
    first && loaded
      ? around && around !== missing
        ? around
        : destination(first, loaded, needed)
      : undefined
  const overview = !first?.dates
  const pickedNow = useSteady(() => picked)
  const rangeNow = useSteady(() => needed)
  const retry = useCallback(() => setFailed(undefined), [])
  const stopped = !!revision && failed === revision
  const conflicts = useRef(0)
  const refresh = useCallback(() => {
    void client.invalidateQueries({ queryKey: key, exact: true })
  }, [client, key])
  const fallback = useCallback(() => {
    // Restore the original cursor, so the existing compact request takes over.
    client.setQueryData<Pages>(key, (data) => {
      if (!data || data.pages[0].window_revision !== revision) return data
      return { pages: [{ ...data.pages[0], window_revision: undefined }], pageParams: [null] }
    })
  }, [client, key, revision])
  useEffect(() => {
    if (!revision || stopped) return
    const restoring = last.current && last.current.revision !== revision ? last.current : null
    const request = restoring?.id ?? target
    if (request === undefined) return
    const controller = new AbortController()
    const { signal } = controller
    void fetchLibraryWindow(revision, request, overview, signal)
      .then((page) => {
        if (signal.aborted) return
        if (
          page.revision !== revision ||
          page.total !== first?.total ||
          !page.assets.length ||
          (typeof request === 'number' && request !== page.start) ||
          (typeof request === 'string' &&
            (page.position == null ||
              page.assets[page.position - page.start]?.asset_id !== request)) ||
          page.assets.some((asset) => asset.is_paired)
        ) {
          fallback()
          return
        }
        conflicts.current = 0
        if (
          restoring &&
          last.current === restoring &&
          page.position != null &&
          place.current.anchor
        ) {
          last.current = null
          place.current.anchor.index = page.position
          setRestoreKey((prev) => prev + 1)
        }
        client.setQueryData<Pages>(
          key,
          (data) => data && addWindow(data, page, rangeNow(), pickedNow())
        )
      })
      .catch((error: { status?: number }) => {
        if (signal.aborted) return
        if (error.status === 409) {
          if (++conflicts.current > 2) fallback()
          else refresh()
        } else if (error.status === 404 && typeof request === 'string') {
          last.current = null
          setMissing(request)
        } else if (error.status === 404 || error.status === 422) fallback()
        else setFailed(revision)
      })
    return () => controller.abort()
  }, [
    client,
    fallback,
    first?.total,
    key,
    overview,
    place,
    pickedNow,
    rangeNow,
    refresh,
    missing,
    revision,
    stopped,
    target,
  ])

  // A short range fits in one server window. Larger selections still use
  // the compact order. Verify every overlapping ID before applying either.
  const selecting = useRef<AbortController | null>(null)
  useLayoutEffect(
    () => () => {
      selecting.current?.abort()
    },
    [key, revision, picked]
  )
  const select = async (
    from: number,
    to: number,
    apply: (ids: string[]) => void,
    onFailure: () => void
  ) => {
    if (!revision || !first) return
    selecting.current?.abort()
    const controller = new AbortController()
    selecting.current = controller
    const { signal } = controller
    try {
      const start = Math.min(from, to)
      const count = Math.abs(to - from) + 1
      if (count <= 2 * WINDOW && count < first.total) {
        const page = await fetchLibraryWindow(revision, start, false, signal, count)
        if (signal.aborted) return
        const data = client.getQueryData<Pages>(key)
        if (data?.pages[0]?.window_revision !== revision) return
        const known = windowTiles(data.pages)
        const ids = page.assets.map((photo) => photo.asset_id)
        if (
          page.revision !== revision ||
          page.start !== start ||
          page.total !== first.total ||
          ids.length !== count ||
          new Set(ids).size !== count ||
          page.assets.some(({ asset_id, is_paired }, i) => {
            const previous = known.at(start + i)
            const position = known.positions.get(asset_id)
            return (
              is_paired ||
              (previous && previous.id !== asset_id) ||
              (position !== undefined && position !== start + i)
            )
          })
        ) {
          onFailure()
          refresh()
          return
        }
        const keep = new Set([...(pickedNow() ?? []), ...ids])
        client.setQueryData<Pages>(key, addWindow(data, page, rangeNow(), keep))
        apply(ids)
        return
      }
      const compact = await fetchCompactPhotos({ mode: 'all', revision }, signal)
      const assets = await unpackPhotos(compact, undefined, signal)
      if (signal.aborted) return
      const data = client.getQueryData<Pages>(key)
      if (data?.pages[0]?.window_revision !== revision) return
      if (
        assets.length !== first.total ||
        compact.total !== first.total ||
        compact.paired ||
        data.pages.some(({ start = 0, assets: known }) =>
          known.some((photo, i) => assets[start + i]?.asset_id !== photo.asset_id)
        )
      ) {
        onFailure()
        refresh()
        return
      }
      const photos: ImageHubAssetsPage['assets'] = assets
      for (const { start = 0, assets: known } of data.pages)
        known.forEach((photo, index) => {
          photos[start + index] = photo
        })
      client.setQueryData<Pages>(key, {
        pages: [{ assets: photos, total: first.total }],
        pageParams: [null],
      })
      apply(photos.slice(Math.min(from, to), Math.max(from, to) + 1).map((photo) => photo.asset_id))
    } catch (error) {
      if (signal.aborted) return
      onFailure()
      if ((error as { status?: number }).status === 409) refresh()
    } finally {
      if (selecting.current === controller) selecting.current = null
    }
  }
  return {
    load,
    stopped,
    retry,
    select,
    restoreKey,
    missingSelection,
  }
}
