import React, { useCallback, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router-dom'
import { AppHeader, BottomNav } from '../components/AppNav'
import PageTitle from '../components/PageTitle'
import NoticeBar from '../components/NoticeBar'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import { SelectMark } from '../components/SelectMark'
import { SelectedAtBottom, SelectedAtTop } from '../components/SelectedPhotos'
import SimilarViewer from '../features/hub/components/SimilarViewer'
import { countLabel, photoDateLabel } from '../features/hub/utils'
import { withBase } from '../shared/api/base'
import { gridSrcSet } from '../shared/api/gridImages'
import {
  fetchSimilarPhotos,
  keepSimilarPhotos,
  SIMILAR_GROUPS,
  type SimilarGroup,
  type SimilarPhotos,
} from '../shared/api/similar'
import { moveToTrash, restoreFromTrash } from '../shared/api/trash'
import SourceSelect from '../components/SourceSelect'
import { useSourceFilter } from '../shared/hooks/useSourceFilter'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import SimilarIcon from '../shared/icons/SimilarIcon'
import TrashIcon from '../shared/icons/TrashIcon'
import { count, t } from '../shared/i18n'
import LoadFailed from '../components/LoadFailed'
import { formatNumber } from '../shared/format'
import { countPhotos } from '../shared/countPhotos'

/** As many as the server gives. */
const MOST_GROUPS = 1000

const idsOf = (group: SimilarGroup) => group.shots.map((shot) => shot.asset.asset_id)

/** How often the page asks how far the comparison is. */
const WAITING_MS = 2_000

const waitingOf = (data?: SimilarPhotos) => Math.max(0, (data?.photos ?? 0) - (data?.compared ?? 0))

/** Several shots of one scene side by side, to keep the best of them. */
export default function Similar() {
  const { compact } = useCompactLayout()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const location = useLocation()
  /** The photos that go to the trash. */
  const [marked, setMarked] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{
    message: string
    failed?: boolean
    undo?: () => void
  } | null>(null)
  const { can, source, choose } = useSourceFilter()
  const [limit, setLimit] = useState(SIMILAR_GROUPS)
  const query = useQuery({
    queryKey: ['imagehub-similar', source, limit],
    queryFn: () => fetchSimilarPhotos(source, limit),
    // The first groups stay while more are loaded, but not those of another choice.
    placeholderData: (previous, before) => (before?.queryKey[1] === source ? previous : undefined),
    refetchOnWindowFocus: false,
    // The server compares in the background, and more groups may follow.
    refetchInterval: ({ state }) => (waitingOf(state.data) ? WAITING_MS : false),
  })
  const groups = useMemo(() => query.data?.groups ?? [], [query.data])
  const total = query.data?.total ?? 0
  const photos = query.data?.photos ?? 0
  const compared = query.data?.compared ?? 0
  const waiting = waitingOf(query.data)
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

  const run = async (
    action: () => Promise<{ changed: number }>,
    expected: number,
    done: typeof notice,
    failed: string
  ) => {
    setBusy(true)
    try {
      const { changed } = await action()
      setMarked(new Set())
      // The library and the projects change too.
      await queryClient.invalidateQueries()
      setNotice(
        changed === expected
          ? done
          : {
              message: t('The list changed. Check the library and trash.'),
              failed: true,
            }
      )
    } catch (error) {
      setNotice({
        message: `${failed} ${error instanceof Error ? error.message : ''}`.trim(),
        failed: true,
      })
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
      ids.length,
      {
        message: t('{value} moved to the trash.', { value: countLabel(chosen.length) }),
        undo: () =>
          void run(
            () => restoreFromTrash(ids),
            ids.length,
            { message: t('The photos are back.') },
            t('Could not restore the photos.')
          ),
      },
      t('Could not move the photos.')
    )
  }
  /** The group is done, and does not come back until another photo joins it. */
  const keepAll = async (group: SimilarGroup, kept = true) => {
    setBusy(true)
    try {
      const ids = group.shots.flatMap((shot) => shot.asset_ids)
      await keepSimilarPhotos(ids, kept)
      setMarked((previous) => new Set([...previous].filter((id) => !ids.includes(id))))
      await queryClient.invalidateQueries({ queryKey: ['imagehub-similar'] })
      setNotice(
        kept
          ? {
              message: t('This group is done. All of its photos stay.'),
              undo: () => void keepAll(group, false),
            }
          : null
      )
    } catch (error) {
      const reason = error instanceof Error ? error.message : ''
      setNotice({ message: t('Could not save it. {reason}', { reason }).trim(), failed: true })
    } finally {
      setBusy(false)
    }
  }
  const closeNotice = useCallback(() => setNotice(null), [])
  const progress = waiting ? (
    // No live region: the numbers change every two seconds, and the bar says them.
    <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
      <p className="text-body font-semibold">{t('Comparing your photos…')}</p>
      <progress aria-label={t('Compared photos')} max={photos} value={compared} />
      <p className="text-footnote text-text-muted">
        {t('{compared} of {photos} compared', {
          compared: formatNumber(compared),
          photos: countPhotos(photos),
        })}
      </p>
      <p className="text-footnote text-text-muted">
        {groups.length
          ? t('Arciva goes on in the background. More groups may follow.')
          : t('Arciva goes on in the background. Groups appear here as they are found.')}
      </p>
    </div>
  ) : null
  const picked = {
    count: leaving.size,
    disabled: busy,
    onClear: () => setMarked(new Set()),
    actions: [
      {
        key: 'trash',
        label: busy ? t('Moving…') : t('Move to trash'),
        icon: <TrashIcon className="h-5 w-5" />,
        onSelect: moveMarked,
        danger: true,
      },
    ],
  }

  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Similar photos')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-4">
          <SelectedAtTop {...picked}>
            <PageTitle>{t('Similar photos')}</PageTitle>
          </SelectedAtTop>
          {can ? (
            <label className="flex flex-wrap items-center gap-2 text-footnote">
              <span className="font-medium">{t('Phone photos')}</span>
              <SourceSelect
                value={source}
                onChange={choose}
                // With large letters, it gets a line of its own.
                className="field w-auto min-w-0 max-w-max flex-[1_1_12rem]"
              />
            </label>
          ) : null}
          {query.error ? (
            <LoadFailed onRetry={() => query.refetch()}>
              {t('Could not compare the photos. {message}', { message: query.error.message })}
            </LoadFailed>
          ) : query.isPending ? (
            <Loading>{t('Loading similar photos…')}</Loading>
          ) : groups.length ? (
            <>
              {progress}
              <p className="text-sm text-text-muted">
                {count(
                  total,
                  '1 group of photos that show nearly the same. Open a photo to look closely, and select what can go.',
                  '{n} groups of photos that show nearly the same. Open a photo to look closely, and select what can go.'
                )}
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
                    className="rounded-card border border-border bg-surface p-3"
                  >
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <h2 className="min-w-0 flex-[1_1_10rem] text-sm font-semibold">
                        {countLabel(ids.length)}
                        <span className="block text-xs font-normal text-text-muted">
                          {photoDateLabel(group.shots[0].asset)}
                        </span>
                      </h2>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          aria-pressed={bestOnly}
                          onClick={() => keepBest(group)}
                          className="btn btn--secondary btn--compact max-w-full"
                        >
                          {t('Mark the others')}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void keepAll(group)}
                          title={t('Keep all photos, and do not show this group again')}
                          className="btn btn--secondary btn--compact max-w-full"
                        >
                          {t('Keep all')}
                        </button>
                      </div>
                    </div>
                    {/* Fewer columns with large letters: the badge and the circle need room beside
                        each other. The 1px is for a third that is rounded up. */}
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(5rem,(100%-0.75rem)/3-1px)),1fr))] gap-1.5 sm:grid-cols-[repeat(auto-fill,minmax(max(5rem,(100%-1.125rem)/4-1px),1fr))] lg:grid-cols-[repeat(auto-fill,minmax(max(5rem,(100%-2.5rem)/6-1px),1fr))] lg:gap-2">
                      {group.shots.map(({ asset }) => {
                        const leaves = leaving.has(asset.asset_id)
                        return (
                          <div
                            key={asset.asset_id}
                            className={`relative aspect-square overflow-hidden rounded-tile bg-surface-muted ${leaves ? 'ring-2 ring-primary' : ''}`}
                          >
                            <button
                              type="button"
                              onClick={() => show(asset.asset_id)}
                              aria-label={t('Open {original_filename}', {
                                original_filename: asset.original_filename,
                              })}
                              className="block h-full w-full focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                            >
                              <img
                                src={withBase(asset.thumb_url) ?? undefined}
                                srcSet={gridSrcSet(asset)}
                                sizes="(min-width: 1024px) 180px, 33vw"
                                alt=""
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover"
                              />
                            </button>
                            {asset.asset_id === group.best_asset_id ? (
                              <span className="badge badge--photo pointer-events-none absolute bottom-1.5 left-1.5">
                                {t('Suggested')}
                              </span>
                            ) : null}
                            <button
                              type="button"
                              aria-pressed={leaves}
                              aria-label={t('Select {name}', { name: asset.original_filename })}
                              title={t('Select {name}', { name: asset.original_filename })}
                              onClick={() => toggle(asset.asset_id)}
                              className="absolute right-0 top-0 flex h-control w-control items-start justify-end p-1.5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                            >
                              <SelectMark selected={leaves} />
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  </section>
                )
              })}
              {total > groups.length ? (
                <button
                  type="button"
                  disabled={query.isPlaceholderData || limit >= MOST_GROUPS}
                  onClick={() => setLimit(Math.min(limit + SIMILAR_GROUPS, MOST_GROUPS))}
                  className="btn btn--secondary mb-2 self-center"
                >
                  {query.isPlaceholderData
                    ? t('Comparing your photos…')
                    : count(total - groups.length, 'Show {n} more group', 'Show more groups ({n})')}
                </button>
              ) : null}
            </>
          ) : waiting ? (
            <div className="m-auto w-full max-w-md">{progress}</div>
          ) : (
            <div className="m-auto">
              <EmptyState
                icon={<SimilarIcon />}
                title={t('No similar photos')}
                action={{ label: t('To the library'), onSelect: () => navigate('/library') }}
              >
                {t(
                  'Several shots of one scene appear here, so that you can keep the best of them.'
                )}
              </EmptyState>
            </div>
          )}
        </div>
      </main>
      <SelectedAtBottom {...picked} />
      {compact && !leaving.size ? <BottomNav /> : null}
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
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} onUndo={notice.undo} /> : null}
    </div>
  )
}
