import React, { useCallback, useMemo, useState } from 'react'
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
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
import { t } from '../shared/i18n'

/** Deleted photos, until they are restored or deleted for good. */
export default function Trash() {
  const { compact } = useCompactLayout()
  const thumbSize = useThumbSize()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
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
      t('Could not restore the photos.')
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
      <AppHeader title={t('Trash')} />
      <main className="safe-x flex min-h-0 flex-1 flex-col">
        <div className="page flex min-h-0 flex-1 flex-col gap-3 pb-0!">
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`min-w-0 flex-1 ${selectedIds.length ? 'basis-full sm:basis-52' : 'basis-52'}`}
            >
              <PageTitle
                hint={
                  selectedIds.length
                    ? t('{value} selected', { value: selectedIds.length })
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
            {selectedIds.length ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void restore(selectedIds)}
                className="btn btn--primary btn--compact"
              >
                {t('Restore')}
              </button>
            ) : null}
            {total ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(selectedIds.length ? selectedIds : 'all')}
                className="btn btn--danger-plain btn--compact"
              >
                {selectedIds.length ? t('Delete for good') : t('Empty trash')}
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
                    className="h-11 px-3 font-semibold underline"
                  >
                    {t('Try again')}
                  </button>
                </>
              )
            ) : query.isLoading ? (
              message(t('Loading photos…'))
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
      {compact ? <BottomNav /> : null}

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
              label: selected.has(menu.tile.id) ? t('Remove from the selection') : t('Select'),
              onSelect: () => toggle(menu.tile),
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
              t('Could not delete the photos.')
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
