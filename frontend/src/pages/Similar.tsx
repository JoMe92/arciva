import React, { useCallback, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import NoticeBar from '../components/NoticeBar'
import EmptyState from '../components/EmptyState'
import SimilarViewer from '../features/hub/components/SimilarViewer'
import { countLabel, photoDateLabel } from '../features/hub/utils'
import { withBase } from '../shared/api/base'
import { gridSrcSet } from '../shared/api/gridImages'
import { fetchSimilarPhotos, type SimilarGroup } from '../shared/api/similar'
import { moveToTrash, restoreFromTrash } from '../shared/api/trash'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import SimilarIcon from '../shared/icons/SimilarIcon'
import TrashIcon from '../shared/icons/TrashIcon'

const buttonClass =
  'inline-flex h-11 items-center justify-center whitespace-nowrap rounded-full border px-4 text-[13px] font-semibold disabled:opacity-45 lg:h-10'

const idsOf = (group: SimilarGroup) => group.shots.map((shot) => shot.asset.asset_id)

/** Several shots of one scene side by side, to keep the best of them. */
export default function Similar() {
  const { compact, short } = useCompactLayout()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  /** The photos that go to the trash. */
  const [marked, setMarked] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ message: string; undoIds?: string[] } | null>(null)
  const query = useQuery({
    queryKey: ['imagehub-similar'],
    queryFn: fetchSimilarPhotos,
    refetchOnWindowFocus: false,
  })
  const groups = useMemo(() => query.data?.groups ?? [], [query.data])
  const total = query.data?.total ?? 0
  // A photo in the large view is a step in the history, so the back gesture closes it.
  const openId = (location.state as { photo?: string } | null)?.photo
  const openGroup = groups.find((group) => idsOf(group).includes(openId ?? ''))
  const show = (id: string, replace = false) =>
    navigate(location.pathname, { state: { photo: id }, replace })
  const leaving = useMemo(
    () => new Set(groups.flatMap(idsOf).filter((id) => marked.has(id))),
    [groups, marked]
  )

  const toggle = (id: string) =>
    setMarked((previous) => {
      const next = new Set(previous)
      if (!next.delete(id)) next.add(id)
      return next
    })
  /** Marks all but the suggested photo, or none if it is so already. */
  const keepBest = (group: SimilarGroup) =>
    setMarked((previous) => {
      const next = new Set(previous)
      const others = idsOf(group).filter((id) => id !== group.best_asset_id)
      const done = others.every((id) => next.has(id)) && !next.has(group.best_asset_id)
      next.delete(group.best_asset_id)
      others.forEach((id) => (done ? next.delete(id) : next.add(id)))
      return next
    })

  const run = async (action: () => Promise<unknown>, done: typeof notice, failed: string) => {
    setBusy(true)
    try {
      await action()
      setMarked(new Set())
      // The library and the projects change too.
      await queryClient.invalidateQueries()
      setNotice(done)
    } catch (error) {
      setNotice({ message: `${failed} ${error instanceof Error ? error.message : ''}`.trim() })
    } finally {
      setBusy(false)
    }
  }
  const moveMarked = () => {
    const shots = groups.flatMap((group) => group.shots)
    const chosen = shots.filter((shot) => leaving.has(shot.asset.asset_id))
    const ids = chosen.flatMap((shot) => shot.asset_ids)
    void run(
      () => moveToTrash(ids),
      { message: `${countLabel(chosen.length)} moved to the trash.`, undoIds: ids },
      'Could not move the photos.'
    )
  }
  const closeNotice = useCallback(() => setNotice(null), [])
  const undoIds = notice?.undoIds

  return (
    <div className="app-screen flex flex-col bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <AppHeader title="Similar photos" />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-4 px-3 py-3 lg:px-6 lg:py-4">
          {compact ? null : (
            <h1 className="text-2xl font-semibold tracking-tight">Similar photos</h1>
          )}
          {query.error ? (
            <div className="m-auto text-center text-sm">
              <p role="alert">Could not compare the photos. {query.error.message}</p>
              <button
                type="button"
                onClick={() => query.refetch()}
                className="h-11 px-3 font-semibold underline"
              >
                Try again
              </button>
            </div>
          ) : query.isLoading ? (
            <p role="status" className="m-auto text-sm text-[var(--text-muted,#6B645B)]">
              Comparing your photos…
            </p>
          ) : groups.length ? (
            <>
              <p className="text-sm text-[var(--text-muted,#6B645B)]">
                {total === 1 ? '1 group' : `${total} groups`} of photos that show nearly the same.
                Open a photo to look closely, and mark what can go.
              </p>
              {groups.map((group) => {
                const ids = idsOf(group)
                const bestOnly =
                  !leaving.has(group.best_asset_id) &&
                  ids.every((id) => id === group.best_asset_id || leaving.has(id))
                return (
                  <section
                    key={ids[0]}
                    aria-label={`${countLabel(ids.length)}, ${photoDateLabel(group.shots[0].asset)}`}
                    className="rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-3"
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <h2 className="min-w-0 flex-1 text-sm font-semibold">
                        {countLabel(ids.length)}
                        <span className="block text-xs font-normal text-[var(--text-muted,#6B645B)]">
                          {photoDateLabel(group.shots[0].asset)}
                        </span>
                      </h2>
                      <button
                        type="button"
                        aria-pressed={bestOnly}
                        onClick={() => keepBest(group)}
                        className={`${buttonClass} ${
                          bestOnly
                            ? 'border-[var(--primary,#A56A4A)] bg-[var(--sand-100,#F3EBDD)]'
                            : 'border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]'
                        }`}
                      >
                        Keep only the best
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-6 lg:gap-2">
                      {group.shots.map(({ asset }) => {
                        const leaves = leaving.has(asset.asset_id)
                        return (
                          <div
                            key={asset.asset_id}
                            className="relative aspect-square overflow-hidden rounded-lg bg-[var(--sand-100,#F3EBDD)]"
                          >
                            <button
                              type="button"
                              onClick={() => show(asset.asset_id)}
                              aria-label={`Open ${asset.original_filename}`}
                              className="block h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring,#C78772)]"
                            >
                              <img
                                src={withBase(asset.thumb_url) ?? undefined}
                                srcSet={gridSrcSet(asset)}
                                sizes="(min-width: 1024px) 180px, 33vw"
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className={`h-full w-full object-cover ${leaves ? 'opacity-35' : ''}`}
                              />
                            </button>
                            {asset.asset_id === group.best_asset_id ? (
                              <span className="pointer-events-none absolute left-1.5 top-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white">
                                Suggested
                              </span>
                            ) : null}
                            <button
                              type="button"
                              aria-pressed={leaves}
                              aria-label={`Move ${asset.original_filename} to the trash`}
                              onClick={() => toggle(asset.asset_id)}
                              className="absolute bottom-0 right-0 flex h-11 w-11 items-center justify-center text-white"
                            >
                              <span
                                className={`flex h-8 w-8 items-center justify-center rounded-full ${leaves ? 'bg-[#B42318]' : 'bg-black/55'}`}
                              >
                                <TrashIcon className="h-4 w-4" />
                              </span>
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
              {total > groups.length ? (
                <p className="pb-2 text-center text-sm text-[var(--text-muted,#6B645B)]">
                  {total - groups.length} more groups appear when these are done.
                </p>
              ) : null}
            </>
          ) : (
            <div className="m-auto">
              <EmptyState
                icon={<SimilarIcon />}
                title="No similar photos"
                action={{ label: 'To the library', onSelect: () => navigate('/library') }}
              >
                Several shots of one scene appear here, so that you can keep the best of them.
              </EmptyState>
            </div>
          )}
        </div>
      </main>
      {leaving.size ? (
        <div
          role="group"
          aria-label="Marked photos"
          className="safe-x safe-bottom flex-shrink-0 border-t border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]"
        >
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-3 py-2 lg:px-6">
            <p className="min-w-0 flex-1 text-sm font-semibold" aria-live="polite">
              {leaving.size} marked
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => setMarked(new Set())}
              className={`${buttonClass} border-[var(--border,#E1D3B9)]`}
            >
              Clear
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={moveMarked}
              className={`${buttonClass} border-transparent bg-[var(--primary,#A56A4A)] text-[var(--primary-contrast,#FFFFFF)]`}
            >
              {busy ? 'Moving…' : 'Move to trash'}
            </button>
          </div>
        </div>
      ) : null}
      {compact && (short || !leaving.size) ? <BottomNav /> : null}
      {openGroup && openId ? (
        <SimilarViewer
          shots={openGroup.shots}
          index={idsOf(openGroup).indexOf(openId)}
          bestId={openGroup.best_asset_id}
          leaving={leaving}
          onIndexChange={(index) => show(idsOf(openGroup)[index], true)}
          onToggle={toggle}
          onClose={() => navigate(-1)}
        />
      ) : null}
      {notice ? (
        <NoticeBar
          notice={notice}
          onClose={closeNotice}
          onUndo={
            undoIds
              ? () =>
                  void run(
                    () => restoreFromTrash(undoIds),
                    { message: 'The photos are back.' },
                    'Could not restore the photos.'
                  )
              : undefined
          }
        />
      ) : null}
    </div>
  )
}
