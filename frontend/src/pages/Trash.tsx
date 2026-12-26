import React, { useCallback, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import ActionBar from '../components/ActionBar'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
import TurnIcon from '../components/TurnIcon'
import ContextMenu from '../components/ContextMenu'
import { menuPlace, type MenuPlace } from '../components/menuPlace'
import NoticeBar from '../components/NoticeBar'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import TrashIcon from '../shared/icons/TrashIcon'
import ModalShell from '../components/modals/ModalShell'
import AssetTile from '../features/hub/components/AssetTile'
import PhotoViewer from '../features/hub/components/PhotoViewer'
import VirtualizedAssetGrid from '../features/hub/components/VirtualizedAssetGrid'
import type { HubTile, VirtualMetrics } from '../features/hub/types'
import { countLabel, groupAssetsByPair } from '../features/hub/utils'
import { deleteForGood, fetchTrash, moveToTrash, restoreFromTrash } from '../shared/api/trash'
import { useBack } from '../shared/back'
import { useEditShortcuts } from '../features/workspace/components/CompareButton'
import { useShortcuts } from '../shared/hooks/useShortcuts'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { formatNumber } from '../shared/format'
import { useThumbSize } from '../shared/thumbSize'
import { t } from '../shared/i18n'

/** Deleted photos, until they are restored or deleted for good. */
export default function Trash() {
  const { compact, short } = useCompactLayout()
  const navigate = useNavigate()
  const location = useLocation()
  const thumbSize = useThumbSize()
  const queryClient = useQueryClient()
  /** Null while a click opens a photo. */
  const [picked, setPicked] = useState<Set<string> | null>(null)
  const lastPickedRef = useRef<string | null>(null)
  const [confirming, setConfirming] = useState<string[] | 'all' | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{
    message: string
    failed?: boolean
    undoIds?: string[]
  } | null>(null)

  const query = useInfiniteQuery({
    queryKey: ['trash'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchTrash(pageParam),
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  })
  const tiles = useMemo(
    () => groupAssetsByPair(query.data?.pages.flatMap((page) => page.assets) ?? []),
    [query.data]
  )
  const total = query.data?.pages[0]?.total ?? 0
  const days = query.data?.pages[0]?.retention_days
  const pickedTiles = tiles.filter((tile) => picked?.has(tile.id))
  const selectedIds = pickedTiles.flatMap((tile) => tile.assetIds)

  // The open photo is part of the history, so going back closes it.
  const openId = (location.state as { photo?: string } | null)?.photo
  const openIndex = openId ? tiles.findIndex((tile) => tile.id === openId) : -1
  const show = (tile: HubTile, replace = false) =>
    navigate(location.pathname, { state: { photo: tile.id }, replace })
  /** An open photo that is gone makes room for the next one. */
  const leaveOpen = (ids: string[]) => {
    const open = tiles[openIndex]
    if (!open || !open.assetIds.some((id) => ids.includes(id))) return
    const next = tiles[openIndex + 1] ?? tiles[openIndex - 1]
    if (next) show(next, true)
    else navigate(-1)
  }

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query
  const handleScrollMetrics = useCallback(
    ({ scrollTop, scrollHeight, clientHeight }: VirtualMetrics) => {
      if (scrollTop + 2 * clientHeight >= scrollHeight && hasNextPage && !isFetchingNextPage)
        void fetchNextPage()
    },
    [fetchNextPage, hasNextPage, isFetchingNextPage]
  )

  const run = async (
    action: () => Promise<unknown>,
    done: typeof notice,
    failed: string,
    ids: string[] = []
  ) => {
    setBusy(true)
    try {
      await action()
      setPicked(null)
      setNotice(done)
      leaveOpen(ids)
    } catch (error) {
      setNotice({
        message: `${failed} ${error instanceof Error ? error.message : ''}`.trim(),
        failed: true,
      })
    } finally {
      setBusy(false)
      setConfirming(null)
      // The library and the projects change too.
      void queryClient.invalidateQueries()
    }
  }

  const restore = (ids: string[]) =>
    run(
      () => restoreFromTrash(ids),
      { message: t('{value} restored.', { value: countLabel(ids.length) }), undoIds: ids },
      t('Could not restore the photos.'),
      ids
    )
  const pick = (tile: HubTile, range = false) => {
    const from = range ? tiles.findIndex((other) => other.id === lastPickedRef.current) : -1
    const to = tiles.indexOf(tile)
    lastPickedRef.current = tile.id
    setPicked((prev) => {
      const next = new Set(prev)
      if (from >= 0)
        for (const other of tiles.slice(Math.min(from, to), Math.max(from, to) + 1))
          next.add(other.id)
      else if (!next.delete(tile.id)) next.add(tile.id)
      return next
    })
  }
  const keyPick = (tile: HubTile, from?: HubTile) => {
    if (from && !picked?.has(from.id)) pick(from)
    if (from) lastPickedRef.current = from.id
    pick(tile, Boolean(from))
  }
  const picking = picked !== null
  useBack(picking, () => setPicked(null))
  useShortcuts({ escape: picking ? () => setPicked(null) : undefined })
  useEditShortcuts({
    // Only those on the page. The number above them says how many.
    onSelectAll: () => {
      if (tiles.length) setPicked(new Set(tiles.map(({ id }) => id)))
    },
    onRemove: selectedIds.length && !busy ? () => setConfirming(selectedIds) : undefined,
  })
  const [menu, setMenu] = useState<{ place: MenuPlace; tile: HubTile } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const menuIds = menu ? (picked?.has(menu.tile.id) ? selectedIds : menu.tile.assetIds) : []
  const closeNotice = useCallback(() => setNotice(null), [])
  const undoIds = notice?.undoIds

  const message = (content: React.ReactNode) => (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-[var(--text-muted,#6B645B)]">
      {content}
    </div>
  )

  return (
    <div className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <AppHeader title={t('Trash')} />
      <main className="safe-x flex min-h-0 flex-1 flex-col">
        <div className="page flex min-h-0 flex-1 flex-col gap-3 pb-0!">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`min-w-0 flex-1 ${selectedIds.length ? 'basis-full sm:basis-52' : 'basis-40'}`}
            >
              <PageTitle
                hint={
                  picking
                    ? t('{value} selected', { value: formatNumber(pickedTiles.length) })
                    : total && days
                      ? t('{total}. Deleted for good after {days} days.', {
                          total: countLabel(total),
                          days,
                        })
                      : null
                }
              >
                {t('Trash')}
              </PageTitle>
            </div>
            {selectedIds.length && !compact ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void restore(selectedIds)}
                className="btn btn--primary btn--compact"
              >
                {t('Restore')}
              </button>
            ) : null}
            {total && (picking ? selectedIds.length && !compact : true) ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(picking ? selectedIds : 'all')}
                className="btn btn--danger-plain btn--compact"
              >
                {picking ? t('Delete for good') : t('Empty trash')}
              </button>
            ) : null}
            {tiles.length ? (
              <button
                type="button"
                aria-pressed={picking}
                onClick={() => setPicked(picking ? null : new Set())}
                className="btn btn--plain btn--compact"
              >
                {picking ? t('Done') : t('Select')}
              </button>
            ) : null}
          </div>
          <section aria-label={t('Photos')} className="min-h-0 flex-1">
            {query.error ? (
              message(
                <>
                  <p role="alert">
                    {t('Could not load the trash. {message}', { message: query.error.message })}
                  </p>
                  <button
                    type="button"
                    onClick={() => query.refetch()}
                    className="btn btn--secondary btn--compact"
                  >
                    {t('Try again')}
                  </button>
                </>
              )
            ) : query.isLoading ? (
              <div className="flex h-full">
                <Loading>{t('Loading photos…')}</Loading>
              </div>
            ) : tiles.length ? (
              <VirtualizedAssetGrid
                items={tiles}
                viewMode="grid"
                rowHeight={(width) => (compact ? width : (width * 2) / 3 + 56)}
                columnWidth={compact ? thumbSize : 220}
                pinch={compact}
                gap={compact ? 4 : 12}
                onScrollMetrics={handleScrollMetrics}
                openIndex={openIndex}
                onKeySelect={keyPick}
                itemKey={(tile) => tile.id}
                renderItem={(tile, _index, _passing, width) => (
                  <AssetTile
                    tile={tile}
                    viewMode="grid"
                    compact={compact}
                    width={compact ? Math.round(width) : undefined}
                    selected={picked?.has(tile.id)}
                    onClick={(event) => {
                      if (picking || event.ctrlKey || event.metaKey || event.shiftKey)
                        pick(tile, event.shiftKey)
                      else show(tile)
                    }}
                    onSelect={
                      picking || compact ? undefined : (event) => pick(tile, event.shiftKey)
                    }
                    onContextMenu={(event) => {
                      const place = menuPlace(event)
                      if (!place) return
                      // With a finger, the bar at the bottom has the actions.
                      if (!place.touch) setMenu({ place, tile })
                      else if (!picked?.has(tile.id)) pick(tile)
                    }}
                  />
                )}
              />
            ) : (
              <div className="flex h-full items-center justify-center overflow-auto">
                <EmptyState icon={<TrashIcon />} title={t('The trash is empty')}>
                  {days
                    ? t(
                        'Deleted photos stay here for {days} days, so that you can bring them back.',
                        { days }
                      )
                    : t('Deleted photos stay here, so that you can bring them back.')}
                </EmptyState>
              </div>
            )}
          </section>
        </div>
      </main>
      {compact && !picking ? <BottomNav /> : null}
      {compact && picking ? (
        <ActionBar
          disabled={!selectedIds.length || busy}
          rail={short}
          className={short ? 'nav-rail' : ''}
          actions={[
            {
              key: 'restore',
              label: t('Restore'),
              icon: <TurnIcon left className="h-5 w-5" />,
              onSelect: () => void restore(selectedIds),
            },
            {
              key: 'delete',
              label: t('Delete for good'),
              icon: <TrashIcon className="h-5 w-5" />,
              onSelect: () => setConfirming(selectedIds),
              danger: true,
            },
          ]}
        />
      ) : null}
      {openIndex >= 0 ? (
        <PhotoViewer
          tiles={tiles}
          index={openIndex}
          total={total}
          backLabel={t('Back to the trash')}
          onIndexChange={(index) => {
            show(tiles[index], true)
            if (index >= tiles.length - 5 && hasNextPage && !isFetchingNextPage)
              void fetchNextPage()
          }}
          onRestore={() => {
            if (!busy) void restore(tiles[openIndex].assetIds)
          }}
          onDelete={() => setConfirming(tiles[openIndex].assetIds)}
          onClose={() => navigate(-1)}
        />
      ) : null}

      {menu ? (
        <ContextMenu
          place={menu.place}
          label={t('Photo')}
          title={
            menuIds.length > 1 ? countLabel(menuIds.length) : menu.tile.primary.original_filename
          }
          items={[
            { key: 'restore', label: t('Restore'), onSelect: () => void restore(menuIds) },
            {
              key: 'select',
              label: picked?.has(menu.tile.id) ? t('Remove from the selection') : t('Select'),
              onSelect: () => pick(menu.tile),
            },
            {
              key: 'delete',
              separated: true,
              label: t('Delete for good…'),
              icon: <TrashIcon className="h-5 w-5" />,
              onSelect: () => setConfirming(menuIds),
            },
          ]}
          onClose={closeMenu}
        />
      ) : null}
      {confirming ? (
        <ModalShell
          title={confirming === 'all' ? t('Empty trash') : t('Delete for good')}
          onClose={() => setConfirming(null)}
          closeDisabled={busy}
          onPrimary={() =>
            void run(
              () => deleteForGood(confirming),
              {
                message: t('{value} deleted.', {
                  value: countLabel(confirming === 'all' ? total : confirming.length),
                }),
              },
              t('Could not delete the photos.'),
              confirming === 'all' ? [] : confirming
            )
          }
          primaryLabel={busy ? t('Deleting…') : t('Delete for good')}
          primaryDisabled={busy}
          danger
        >
          <p className="text-sm">
            {t(
              '{value} will be deleted from the disk, with ratings and edits. This cannot be undone.',
              { value: countLabel(confirming === 'all' ? total : confirming.length) }
            )}
          </p>
        </ModalShell>
      ) : null}
      {notice ? (
        <NoticeBar
          notice={notice}
          onClose={closeNotice}
          onUndo={
            undoIds
              ? () =>
                  void run(
                    () => moveToTrash(undoIds),
                    {
                      message: t('{value} moved to the trash.', {
                        value: countLabel(undoIds.length),
                      }),
                    },
                    t('Could not move the photos.')
                  )
              : undefined
          }
        />
      ) : null}
    </div>
  )
}
