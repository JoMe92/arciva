import React, { useCallback, useMemo, useState } from 'react'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { AppHeader, BottomNav } from '../components/AppNav'
import ContextMenu from '../components/ContextMenu'
import { menuPlace, type MenuPlace } from '../components/menuPlace'
import NoticeBar from '../components/NoticeBar'
import EmptyState from '../components/EmptyState'
import TrashIcon from '../shared/icons/TrashIcon'
import ModalShell from '../components/modals/ModalShell'
import AssetTile from '../features/hub/components/AssetTile'
import VirtualizedAssetGrid from '../features/hub/components/VirtualizedAssetGrid'
import type { HubTile, VirtualMetrics } from '../features/hub/types'
import { countLabel, groupAssetsByPair } from '../features/hub/utils'
import { deleteForGood, fetchTrash, moveToTrash, restoreFromTrash } from '../shared/api/trash'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { useThumbSize } from '../shared/thumbSize'

const buttonClass =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold disabled:opacity-45 lg:h-10'

/** Deleted photos, until they are restored or deleted for good. */
export default function Trash() {
  const { compact } = useCompactLayout()
  const thumbSize = useThumbSize()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [confirming, setConfirming] = useState<string[] | 'all' | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ message: string; undoIds?: string[] } | null>(null)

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
  const selectedIds = tiles.map((tile) => tile.id).filter((id) => selected.has(id))

  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query
  const handleScrollMetrics = useCallback(
    ({ scrollTop, scrollHeight, clientHeight }: VirtualMetrics) => {
      if (scrollTop + 2 * clientHeight >= scrollHeight && hasNextPage && !isFetchingNextPage)
        void fetchNextPage()
    },
    [fetchNextPage, hasNextPage, isFetchingNextPage]
  )

  const run = async (action: () => Promise<unknown>, done: typeof notice, failed: string) => {
    setBusy(true)
    try {
      await action()
      setSelected(new Set())
      setNotice(done)
    } catch (error) {
      setNotice({ message: `${failed} ${error instanceof Error ? error.message : ''}`.trim() })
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
      { message: `${countLabel(ids.length)} restored.`, undoIds: ids },
      'Could not restore the photos.'
    )
  const toggle = (tile: HubTile) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (!next.delete(tile.id)) next.add(tile.id)
      return next
    })
  const [menu, setMenu] = useState<{ place: MenuPlace; tile: HubTile } | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const menuIds = menu ? (selected.has(menu.tile.id) ? selectedIds : [menu.tile.id]) : []
  const closeNotice = useCallback(() => setNotice(null), [])
  const undoIds = notice?.undoIds

  const message = (content: React.ReactNode) => (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-[var(--text-muted,#6B645B)]">
      {content}
    </div>
  )

  return (
    <div className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <AppHeader title="Trash" />
      <main className="safe-x flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 flex-col gap-2 px-3 pt-2 lg:px-6 lg:pb-4 lg:pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`min-w-0 flex-1 ${selectedIds.length ? 'basis-full sm:basis-52' : 'basis-52'}`}
            >
              {compact ? null : <h1 className="text-2xl font-semibold tracking-tight">Trash</h1>}
              <p className="text-sm text-[var(--text-muted,#6B645B)]" aria-live="polite">
                {selectedIds.length
                  ? `${selectedIds.length} selected`
                  : total && days
                    ? `${countLabel(total)}. Deleted for good after ${days} days.`
                    : ''}
              </p>
            </div>
            {selectedIds.length ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void restore(selectedIds)}
                className={`${buttonClass} border-[var(--primary,#A56A4A)] bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)]`}
              >
                Restore
              </button>
            ) : null}
            {total ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(selectedIds.length ? selectedIds : 'all')}
                className={`${buttonClass} border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--danger,#C73A37)]`}
              >
                {selectedIds.length ? 'Delete for good' : 'Empty trash'}
              </button>
            ) : null}
          </div>
          <section aria-label="Photos" className="min-h-0 flex-1">
            {query.error ? (
              message(
                <>
                  <p role="alert">Could not load the trash. {query.error.message}</p>
                  <button
                    type="button"
                    onClick={() => query.refetch()}
                    className="h-11 px-3 font-semibold underline"
                  >
                    Try again
                  </button>
                </>
              )
            ) : query.isLoading ? (
              message('Loading photos…')
            ) : tiles.length ? (
              <VirtualizedAssetGrid
                items={tiles}
                viewMode="grid"
                rowHeight={(width) => (compact ? width : (width * 2) / 3 + 56)}
                columnWidth={compact ? thumbSize : 220}
                pinch={compact}
                gap={compact ? 4 : 12}
                onScrollMetrics={handleScrollMetrics}
                itemKey={(tile) => tile.id}
                renderItem={(tile, _index, _passing, width) => (
                  <AssetTile
                    tile={tile}
                    viewMode="grid"
                    compact={compact}
                    width={compact ? Math.round(width) : undefined}
                    selected={selected.has(tile.id)}
                    onClick={() => toggle(tile)}
                    onContextMenu={(event) => {
                      const place = menuPlace(event)
                      if (place) setMenu({ place, tile })
                    }}
                  />
                )}
              />
            ) : (
              <div className="flex h-full items-center justify-center overflow-auto">
                <EmptyState icon={<TrashIcon />} title="The trash is empty">
                  {days
                    ? `Deleted photos stay here for ${days} days, so that you can bring them back.`
                    : 'Deleted photos stay here, so that you can bring them back.'}
                </EmptyState>
              </div>
            )}
          </section>
        </div>
      </main>
      {compact ? <BottomNav /> : null}

      {menu ? (
        <ContextMenu
          place={menu.place}
          label="Photo"
          title={
            menuIds.length > 1 ? countLabel(menuIds.length) : menu.tile.primary.original_filename
          }
          items={[
            { key: 'restore', label: 'Restore', onSelect: () => void restore(menuIds) },
            {
              key: 'select',
              label: selected.has(menu.tile.id) ? 'Remove from the selection' : 'Select',
              onSelect: () => toggle(menu.tile),
            },
            {
              key: 'delete',
              separated: true,
              label: 'Delete for good…',
              icon: <TrashIcon className="h-5 w-5" />,
              onSelect: () => setConfirming(menuIds),
            },
          ]}
          onClose={closeMenu}
        />
      ) : null}
      {confirming ? (
        <ModalShell
          title={confirming === 'all' ? 'Empty trash' : 'Delete for good'}
          onClose={() => setConfirming(null)}
          closeDisabled={busy}
          onPrimary={() =>
            void run(
              () => deleteForGood(confirming),
              {
                message: `${countLabel(confirming === 'all' ? total : confirming.length)} deleted.`,
              },
              'Could not delete the photos.'
            )
          }
          primaryLabel={busy ? 'Deleting…' : 'Delete for good'}
          primaryDisabled={busy}
          danger
        >
          <p className="text-sm">
            {countLabel(confirming === 'all' ? total : confirming.length)} will be deleted from the
            disk, with ratings and edits. This cannot be undone.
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
                    { message: `${countLabel(undoIds.length)} moved to the trash.` },
                    'Could not move the photos.'
                  )
              : undefined
          }
        />
      ) : null}
    </div>
  )
}
