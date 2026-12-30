import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import ActiveFilters from '../components/ActiveFilters'
import Disclosure from '../components/Disclosure'
import {
  ClientFeedbackFilters,
  feedbackActive,
  feedbackChips,
  matchesReview,
  visitorLabel,
} from '../features/galleries/ClientFeedbackFilters'
import { FeedbackSync } from '../features/galleries/FeedbackSync'
import { AppHeader, BottomNav } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import Loading from '../components/Loading'
import PageTitle from '../components/PageTitle'
import { ChangeGalleryDialog } from '../features/galleries/ChangeGalleryDialog'
import { DeleteGalleryDialog } from '../features/galleries/DeleteGalleryDialog'
import { formatDay } from '../features/galleries/GalleryFields'
import { EarlierComments, forOwner } from '../features/galleries/EarlierComments'
import { GalleryActions } from '../features/galleries/GalleryActions'
import { LinkReach } from '../features/galleries/GalleryLink'
import { flowOf, GalleryFlow } from '../features/galleries/GalleryFlow'
import { GalleryPhotoDialog } from '../features/galleries/GalleryPhotoDialog'
import { GallerySelectionDialog } from '../features/galleries/GallerySelectionDialog'
import { GalleryState, hasEnded } from '../features/galleries/GalleryState'
import { onlyHere, placeName } from '../features/galleries/reach'
import { SharedGalleryDialog } from '../features/galleries/SharedGalleryDialog'
import { ShareGalleryDialog } from '../features/galleries/ShareGalleryDialog'
import { galleryKey, useGalleryWork } from '../features/galleries/useGalleryWork'
import { CheckIcon, ChevronLeftIcon } from '../features/workspace/components/icons'
import {
  fetchGallery,
  galleryPhotoUrl,
  markGallerySeen,
  type ClientFilter,
  type FeedbackGallery,
  type GalleryDetail,
  type GalleryPhoto,
} from '../shared/api/galleries'
import { countPhotos } from '../shared/countPhotos'
import { useKeptView } from '../shared/hooks/useKeptView'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { count, t } from '../shared/i18n'
import { CommentIcon, StarIcon } from '../shared/icons/FeedbackIcons'
import LinkIcon from '../shared/icons/LinkIcon'
import { Comments, Composer } from '../visitor/Talk'
import LoadFailed from '../components/LoadFailed'

type Filter = 'all' | 'chosen' | 'comments'

/** One shared gallery: which photos are in it, and what visitors said. */
export default function GalleryPage() {
  const { id = '' } = useParams()
  const { compact } = useCompactLayout()
  const query = useQuery({
    queryKey: galleryKey(id),
    queryFn: () => fetchGallery(id),
    refetchInterval: ({ state: { data } }) =>
      data?.status === 'rendering' || (data?.link && !data.published && !hasEnded(data))
        ? 2_000
        : 5_000,
  })
  const gallery = query.data
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={gallery?.title ?? t('Gallery')} />
      <main className="@container safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-4">
          {compact ? null : (
            <Link to="/galleries" className="btn btn--plain -ml-3 self-start">
              <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
              {t('All shared galleries')}
            </Link>
          )}
          {gallery ? (
            <>
              {query.error ? (
                <LoadFailed onRetry={() => query.refetch()}>
                  {t('Client feedback may be out of date. The last results are still shown.')}
                </LoadFailed>
              ) : null}
              <Open
                key={gallery.id}
                gallery={gallery}
                received={query.isFetchedAfterMount && query.isSuccess}
              />
            </>
          ) : query.error ? (
            <LoadFailed onRetry={() => query.refetch()}>{query.error.message}</LoadFailed>
          ) : (
            <Loading>{t('Loading the gallery…')}</Loading>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}

function Open({ gallery, received }: { gallery: GalleryDetail; received: boolean }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const work = useGalleryWork(gallery)
  const [dialog, setDialog] = useState<
    'change' | 'delete' | 'selection' | 'publish' | 'deliver' | null
  >(null)
  const location = useLocation()
  const [last, readViewRef] = useKeptView<{ opened: number | null; criteria: ClientFilter }>(
    `gallery-review-${gallery.id}-${location.key}`
  )
  const from = location.state as {
    photo?: string
    project?: string
    feedback?: ClientFilter & { project?: string }
  } | null
  const project = from?.project ?? from?.feedback?.project ?? gallery.project_id
  const [opened, setOpened] = useState<number | null>(() =>
    last ? last.opened : (gallery.photos.find((p) => p.asset_id === from?.photo)?.number ?? null)
  )
  const [criteria, setCriteria] = useState<ClientFilter>(() => {
    if (last) return last.criteria
    const saved = from?.feedback
    if (saved?.gallery !== gallery.id) return {}
    return {
      visitor: saved.visitor,
      comment: saved.comment,
      marked: saved.marked,
      chosen: saved.chosen,
      stars: saved.stars,
    }
  })
  useEffect(() => {
    readViewRef.current = () => ({ opened, criteria })
  }, [opened, criteria, readViewRef])
  const filterTrigger = useRef<HTMLElement>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const { id, selection_new: isNew, feedback_revision: revision } = gallery
  const scope: FeedbackGallery[] =
    revision === undefined
      ? []
      : [
          {
            id,
            title: gallery.title,
            selection_new: isNew,
            feedback_revision: revision,
            on_host: !!gallery.on_host,
            feedback_checked_at: gallery.feedback_checked_at ?? null,
            visitors: gallery.visitors.map(({ id, name, earlier }) => ({
              id,
              name,
              earlier: !!earlier,
            })),
          },
        ]
  const filtered = feedbackActive(criteria)
  const toProject = { ...criteria, gallery: id, mine: from?.feedback?.mine }
  useEffect(() => {
    if (!received || !isNew || filtered || opened !== null || dialog) return
    const seen = revision === undefined ? markGallerySeen(id) : markGallerySeen(id, revision)
    void seen.then(
      () =>
        Promise.all(
          ['galleries', 'feedback-galleries'].map((key) =>
            queryClient.invalidateQueries({ queryKey: [key] })
          )
        ),
      // It stays marked as new, and the next visit tries again.
      () => undefined
    )
  }, [id, isNew, revision, filtered, opened, dialog, queryClient, received])

  const commentCounts = new Map<number, number>()
  for (const { number } of gallery.comments) {
    if (number !== null) commentCounts.set(number, (commentCounts.get(number) ?? 0) + 1)
  }
  const fits = {
    all: () => true,
    chosen: (photo: GalleryPhoto) => photo.chosen_by.length > 0,
    comments: (photo: GalleryPhoto) => commentCounts.has(photo.number),
  }
  const names: Record<Filter, string> = {
    all: t('All'),
    chosen: t('Selected'),
    comments: t('With comments'),
  }
  const shown = gallery.photos.filter((photo) =>
    !scope.length
      ? fits[filter](photo)
      : !filtered || photo.reviews?.some((row) => matchesReview(row, criteria))
  )
  const navigation =
    opened !== null && !shown.some((photo) => photo.number === opened)
      ? [...shown, ...gallery.photos.filter((p) => p.number === opened)].sort(
          (a, b) => a.number - b.number
        )
      : shown
  const rated = gallery.photos.filter((p) => p.stars.length).length
  const pending = gallery.photos.filter((p) => p.reviews?.some((r) => r.open_marked)).length
  const general = gallery.comments.filter(({ number }) => number === null).map(forOwner)
  const talks = Boolean(gallery.comments_allowed || general.length)
  const facts = [
    countPhotos(gallery.photos.length),
    placeName(gallery),
    !gallery.expires_at
      ? t('no end')
      : hasEnded(gallery)
        ? t('ended on {day}', { day: formatDay(gallery.expires_at) })
        : t('until {keptEnd}', { keptEnd: formatDay(gallery.expires_at) }),
    gallery.has_password ? t('with password') : null,
    gallery.views ? count(gallery.views, 'opened once', 'opened {n} times') : t('not opened yet'),
  ]
  const flow = flowOf(gallery)
  const reach =
    !hasEnded(gallery) && (!gallery.on_host || gallery.link) ? (
      <LinkReach gallery={gallery} />
    ) : null
  return (
    <>
      <PageTitle hint={facts.filter(Boolean).join(' · ')}>{gallery.title}</PageTitle>
      <GalleryFlow
        gallery={gallery}
        onUse={() => setDialog('selection')}
        onDeliver={() => setDialog('deliver')}
      />
      <GalleryState gallery={gallery} />
      <div className="max-w-2xl space-y-2">
        {onlyHere(gallery) ? reach : null}
        <GalleryActions
          gallery={gallery}
          managed
          filled={!flow.waiting && !flow.answered}
          onPublish={() => setDialog('publish')}
          onChange={() => setDialog('change')}
          onDelete={() => setDialog('delete')}
        >
          <button
            type="button"
            disabled={work.busy || gallery.status === 'rendering'}
            onClick={work.refresh}
            title={t('Shows the photos with the edits they have now')}
            className="btn btn--secondary"
          >
            {t('Update photos')}
          </button>
          {/* Once it was sent, this is the next step above. */}
          {gallery.photos.some(fits.chosen) && !gallery.selection_sent_at ? (
            <button
              type="button"
              onClick={() => setDialog('selection')}
              className="btn btn--secondary"
            >
              {t('Use the selection…')}
            </button>
          ) : null}
        </GalleryActions>
        {onlyHere(gallery) ? null : reach}
      </div>
      {work.error ? (
        <p role="alert" className="message message--danger">
          {work.error}
        </p>
      ) : null}

      {/* The chat can leave only half the window for the photos and the feedback. */}
      <div
        className={
          gallery.visitors.length || talks
            ? 'grid grid-cols-1 items-start gap-x-6 gap-y-4 @5xl:grid-cols-[minmax(0,1fr)_22rem] @5xl:grid-rows-[auto_1fr]'
            : ''
        }
      >
        {gallery.visitors.length ? (
          <section aria-labelledby="gallery-visitors" className="space-y-2 @5xl:col-start-2">
            <h2 id="gallery-visitors" className="text-title2">
              {t('Visitors')}
            </h2>
            <ul className="space-y-2">
              {gallery.visitors.map((visitor) => (
                <li
                  key={visitor.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border bg-surface p-3"
                >
                  <div className="min-w-0 text-body">
                    <p className="break-words font-semibold">
                      {scope.length
                        ? visitorLabel(gallery, visitor.id)
                        : visitor.name || t('Visitor without a name')}
                    </p>
                    <p className="field-hint">
                      {count(visitor.chosen, '{n} photo selected', '{n} photos selected')}
                      {' · '}
                      {visitor.sent_at
                        ? t('selection sent on {value}', { value: formatDay(visitor.sent_at) })
                        : visitor.earlier
                          ? t('selection not sent')
                          : t('selection not sent yet')}
                      {visitor.earlier && !scope.length ? ` · ${t('with the old link')}` : null}
                    </p>
                    {visitor.message ? (
                      <p className="mt-1 whitespace-pre-line break-words">{visitor.message}</p>
                    ) : null}
                  </div>
                  {visitor.sent_at && !visitor.earlier ? (
                    <button
                      type="button"
                      disabled={work.busy}
                      onClick={() => work.reopen(visitor.id)}
                      className="btn btn--secondary"
                    >
                      {t('Let them change it again')}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section
          aria-labelledby="gallery-photos"
          className="min-w-0 space-y-3 @5xl:col-start-1 @5xl:row-span-2 @5xl:row-start-1"
        >
          <h2 id="gallery-photos" className="text-title2">
            {t('Shared photos')}
          </h2>
          {scope.length ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="field-hint">
                  {count(rated, '{n} rated photo', '{n} rated photos')} ·{' '}
                  {count(pending, '{n} photo with open marks', '{n} photos with open marks')}
                </p>
                {project ? (
                  <Link
                    to={`/projects/${project}`}
                    state={{ feedback: toProject }}
                    className="btn btn--secondary btn--compact"
                  >
                    {t('Show in project')}
                  </Link>
                ) : null}
              </div>
              <FeedbackSync galleries={scope} />
              <Disclosure title={t('Filter client feedback')} triggerRef={filterTrigger}>
                <ClientFeedbackFilters
                  galleries={scope}
                  value={criteria}
                  onChange={setCriteria}
                  fixedGallery
                  allowMine={false}
                />
              </Disclosure>
              <ActiveFilters
                triggerRef={filterTrigger}
                filters={feedbackChips(criteria, setCriteria, scope, true)}
                summary={t('{value} of {length}', {
                  value: shown.length,
                  length: gallery.photos.length,
                })}
                onClear={() => setCriteria({})}
              />
            </>
          ) : gallery.photos.some(fits.chosen) || gallery.photos.some(fits.comments) ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('Which photos')}>
              {(['all', 'chosen', 'comments'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className="chip"
                >
                  {names[key]}{' '}
                  <span className="tabular-nums">{gallery.photos.filter(fits[key]).length}</span>
                </button>
              ))}
            </div>
          ) : null}
          {shown.length ? (
            <ul className="grid grid-cols-3 gap-1.5 @min-[40rem]:grid-cols-4 @5xl:grid-cols-6">
              {shown.map((photo) => (
                <li key={photo.number}>
                  <Tile
                    gallery={gallery}
                    photo={photo}
                    criteria={criteria}
                    comments={commentCounts.get(photo.number) ?? 0}
                    onOpen={() => setOpened(photo.number)}
                  />
                </li>
              ))}
            </ul>
          ) : gallery.photos.length ? (
            <p className="field-hint">{t('No photo fits.')}</p>
          ) : gallery.status === 'rendering' ? null : (
            <EmptyState icon={<LinkIcon />} title={t('This gallery has no photos')}>
              {t(
                'Select photos in the library or in a project, choose “Share gallery”, and then this gallery.'
              )}
            </EmptyState>
          )}
          {gallery.photos.length ? (
            <p className="field-hint">
              {t(
                'To add more, select photos in the library or in a project, choose “Share gallery”, and then this gallery.'
              )}
            </p>
          ) : null}
        </section>

        {talks ? (
          <section aria-labelledby="gallery-talk" className="space-y-3 @5xl:col-start-2">
            <h2 id="gallery-talk" className="text-title2">
              {t('About the whole gallery')}
            </h2>
            <Comments comments={general} actions={work.commentActions} />
            <EarlierComments comments={general} />
            {gallery.published ? (
              <Composer
                filled={false}
                label={t('Write to all visitors')}
                onSend={(text) => work.answer(null, text)}
              />
            ) : null}
          </section>
        ) : null}
      </div>

      {opened !== null ? (
        <GalleryPhotoDialog
          gallery={gallery}
          number={opened}
          photos={navigation}
          project={project}
          criteria={toProject}
          work={work}
          onOpen={setOpened}
          onClose={() => setOpened(null)}
        />
      ) : null}
      {dialog === 'change' ? (
        <ChangeGalleryDialog
          gallery={gallery}
          onClose={() => setDialog(null)}
          onChanged={() => {
            setDialog(null)
            void work.reload()
          }}
        />
      ) : null}
      {dialog === 'delete' ? (
        <DeleteGalleryDialog
          gallery={gallery}
          onClose={() => setDialog(null)}
          onDeleted={() => {
            void queryClient.invalidateQueries({ queryKey: ['galleries'] })
            navigate('/galleries', { replace: true })
          }}
        />
      ) : null}
      {dialog === 'publish' ? (
        <SharedGalleryDialog
          publish
          gallery={gallery}
          onClose={() => {
            setDialog(null)
            void work.reload()
          }}
        />
      ) : null}
      {dialog === 'deliver' ? (
        <ShareGalleryDialog
          photoIds={gallery.photos.filter(fits.chosen).map((photo) => photo.asset_id)}
          // The photos may have been edited in a new project, made from the selection.
          projectId={null}
          title={t('{title}: finished photos', { title: gallery.title }).slice(0, 120)}
          delivers={gallery.id}
          onClose={() => {
            setDialog(null)
            void work.reload()
          }}
        />
      ) : null}
      {dialog === 'selection' ? (
        <GallerySelectionDialog
          gallery={gallery}
          onClose={() => {
            setDialog(null)
            void work.reload()
          }}
        />
      ) : null}
    </>
  )
}

function Tile({
  gallery,
  photo,
  comments,
  criteria,
  onOpen,
}: {
  gallery: GalleryDetail
  photo: GalleryPhoto
  comments: number
  criteria: ClientFilter
  onOpen: () => void
}) {
  const chosen = photo.chosen_by.length
  const ratings =
    photo.reviews?.filter((r) => r.stars && matchesReview(r, criteria)).map((r) => r.stars) ??
    photo.stars.map(([, stars]) => stars)
  const single = ratings.length === 1 || criteria.stars ? ratings[0] : undefined
  const others = photo.stars.length - (single ? 1 : ratings.length)
  const stars = single
    ? count(single, '{n} star', '{n} stars')
    : ratings.length
      ? count(ratings.length, '{n} rating', '{n} ratings')
      : null
  const said = [
    chosen ? t('selected by {chosen}', { chosen }) : null,
    stars,
    others > 0 ? count(others, '{n} other rating', '{n} other ratings') : null,
    comments ? count(comments, '{n} comment', '{n} comments') : null,
  ].filter(Boolean)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={[t('Photo {value}', { value: photo.number }), ...said].join(', ')}
      className="block w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span className="relative block aspect-square overflow-hidden rounded-item bg-surface-muted">
        <img
          src={galleryPhotoUrl(gallery.id, photo, 'thumb')}
          alt=""
          loading="lazy"
          className="h-full w-full object-contain"
        />
        {said.length ? (
          <span className="absolute inset-x-1 bottom-1 flex flex-wrap gap-1" aria-hidden="true">
            {chosen ? (
              <span className="badge badge--photo">
                <CheckIcon className="h-3 w-3" /> {chosen}
              </span>
            ) : null}
            {stars ? (
              <span className="badge badge--photo">
                {single ? (
                  <>
                    <StarIcon filled className="h-3 w-3" /> {single}
                  </>
                ) : (
                  stars
                )}
                {others > 0 ? ` +${others}` : null}
              </span>
            ) : null}
            {comments ? (
              <span className="badge badge--photo">
                <CommentIcon className="h-3 w-3" /> {comments}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
    </button>
  )
}
