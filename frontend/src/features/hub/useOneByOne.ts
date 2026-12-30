import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { keepPhotos } from '../../shared/api/discard'
import {
  fetchImageHubAssets,
  type ImageHubAsset,
  type ImageHubAssetFilters,
} from '../../shared/api/hub'
import { moveToTrash, restoreFromTrash } from '../../shared/api/trash'
import { t } from '../../shared/i18n'
import { refreshLibrary } from './libraryUpdates'
import type { HubTile } from './types'
import { groupAssetsByPair } from './utils'

const PAGE = 100
/** Photos that are left when the next ones are loaded. */
const AHEAD = 10

export type Decision = 'keep' | 'trash'
type Decided = {
  tile: HubTile
  decision: Decision
  /** Known once the server has it. */
  sent?: { changed: string[] }
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message : '')

/**
 * Goes through a group of phone photos. What the user decides counts at once, and is sent
 * one after the other. A photo comes back if the server refuses it.
 */
export function useOneByOne(filters: ImageHubAssetFilters, notify: (message: string) => void) {
  const queryClient = useQueryClient()
  const [assets, setAssets] = useState<ImageHubAsset[]>([])
  const [complete, setComplete] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [decided, setDecided] = useState<Decided[]>([])
  const [currentId, setCurrentId] = useState<string | null>(null)

  const chain = useRef<Promise<unknown>>(Promise.resolve())
  /** The place in the list of the server. Photos that have left it do not count any more. */
  const place = useRef({ loaded: 0, gone: 0 })
  const loading = useRef(false)
  const touched = useRef(new Set<string>())
  const inTurn = useCallback((action: () => Promise<void>) => {
    chain.current = chain.current.then(action)
  }, [])

  const left = useMemo(() => {
    const done = new Set(decided.map(({ tile }) => tile.id))
    const tiles = groupAssetsByPair(assets)
    // The other file of a pair may come with the next page.
    if (!complete) tiles.pop()
    // A photo that only the phone has can be neither kept nor deleted here.
    return tiles.filter((tile) => !tile.primary.on_phone && !done.has(tile.id))
  }, [assets, complete, decided])
  const index = Math.max(
    0,
    left.findIndex((tile) => tile.id === currentId)
  )
  const current = left[index] as HubTile | undefined

  const load = useCallback(() => {
    if (loading.current) return
    loading.current = true
    setProblem(null)
    // After what was decided, so that no photo is skipped.
    inTurn(async () => {
      try {
        const { loaded, gone } = place.current
        const cursor = loaded - gone
        const page = await fetchImageHubAssets({
          mode: 'all',
          limit: PAGE,
          filters,
          cursor: cursor ? String(cursor) : undefined,
        })
        place.current.loaded += page.assets.length
        setAssets((known) => [...known, ...page.assets])
        setComplete(!page.next_cursor || !page.assets.length)
      } catch (error) {
        setProblem(reasonOf(error) || t('The photos could not be loaded.'))
      } finally {
        loading.current = false
      }
    })
  }, [filters, inTurn])

  const needsMore = !complete && !problem && left.length < AHEAD
  useEffect(() => {
    if (needsMore) load()
    // Also if a whole page had nothing to decide.
  }, [needsMore, load, assets])

  useEffect(() => {
    const ids = touched.current
    return () => {
      void chain.current.then(() => {
        if (ids.size) void refreshLibrary(queryClient, [...ids])
      })
    }
  }, [queryClient])

  /** Kept photos only leave the list of those that the AI suggests to delete. */
  const leaves = ({ decision, tile }: Decided) =>
    decision === 'trash' || filters.aiDiscards ? tile.assetIds.length : 0

  // A count cannot say which half of a pair we could safely undo. Drop the
  // stale tile, also if Undo already queued its return while we were waiting.
  const forgetPair = (entry: Decided) => {
    const ids = new Set(entry.tile.assetIds)
    setAssets((before) => before.filter((asset) => !ids.has(asset.asset_id)))
    setDecided((before) => before.filter((other) => other !== entry))
    notify(t('The list changed. Check the library and trash.'))
  }

  const decide = (decision: Decision) => {
    if (!current) return
    const entry: Decided = { tile: current, decision }
    const ids = current.assetIds
    ids.forEach((id) => touched.current.add(id))
    setDecided((before) => [...before, entry])
    setCurrentId((left[index + 1] ?? left[index - 1])?.id ?? null)
    inTurn(async () => {
      try {
        if (decision === 'trash') {
          const { changed } = await moveToTrash(ids)
          place.current.gone += leaves(entry)
          if (changed !== ids.length) return forgetPair(entry)
          entry.sent = { changed: ids }
        } else {
          entry.sent = await keepPhotos(ids, true)
          place.current.gone += leaves(entry)
        }
      } catch (error) {
        setDecided((before) => before.filter((other) => other !== entry))
        notify(
          t('The photo is back, as this did not work. {reason}', {
            reason: reasonOf(error),
          }).trim()
        )
      }
    })
  }

  const undo = () => {
    const entry = decided.at(-1)
    if (!entry) return
    setDecided((before) => before.filter((other) => other !== entry))
    setCurrentId(entry.tile.id)
    inTurn(async () => {
      // It has come back already if it was refused.
      if (!entry.sent) return
      try {
        if (entry.decision === 'trash') {
          const { changed } = await restoreFromTrash(entry.sent.changed)
          place.current.gone -= leaves(entry)
          if (changed !== entry.sent.changed.length) forgetPair(entry)
        } else {
          // Photos that were kept before stay so.
          if (entry.sent.changed.length) await keepPhotos(entry.sent.changed, false)
          place.current.gone -= leaves(entry)
        }
      } catch (error) {
        setDecided((before) => [...before, entry])
        notify(t('This could not be undone. {reason}', { reason: reasonOf(error) }).trim())
      }
    })
  }

  const step = (delta: number) => {
    const next = left[index + delta] as HubTile | undefined
    if (next) setCurrentId(next.id)
  }
  const countOf = (decision: Decision) =>
    decided.filter((entry) => entry.decision === decision).length

  return {
    current,
    previous: left[index - 1] as HubTile | undefined,
    next: left[index + 1] as HubTile | undefined,
    /** Unknown as long as there are more photos to load. */
    remaining: complete ? left.length : null,
    kept: countOf('keep'),
    trashed: countOf('trash'),
    last: decided.at(-1)?.decision,
    problem,
    load,
    decide,
    undo,
    step,
  }
}
