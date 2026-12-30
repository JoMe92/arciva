import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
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
  type GalleryDetail,
  type GalleryPhoto,
} from '../shared/api/galleries'
import { countPhotos } from '../shared/countPhotos'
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
            <Open gallery={gallery} />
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

function Open({ gallery }: { gallery: GalleryDetail }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const work = useGalleryWork(gallery)
  const [dialog, setDialog] = useState<
    'change' | 'delete' | 'selection' | 'publish' | 'deliver' | null
  >(null)
  const [opened, setOpened] = useState<number | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const { id, selection_new: isNew } = gallery
  useEffect(() => {
    if (!isNew) return
    void markGallerySeen(id).then(
      () => queryClient.invalidateQueries({ queryKey: ['galleries'] }),
      // It stays marked as new, and the next visit tries again.
      () => undefined
    )
  }, [id, isNew, queryClient])

  const commentsOf = (photo: GalleryPhoto) =>
    gallery.comments.filter(({ number }) => number === photo.number)
  const fits = {
    all: () => true,
    chosen: (photo: GalleryPhoto) => photo.chosen_by.length > 0,
    comments: (photo: GalleryPhoto) => commentsOf(photo).length > 0,
  }
  const names: Record<Filter, string> = {
    all: t('All'),
    chosen: t('Selected'),
    comments: t('With comments'),
  }
  const shown = gallery.photos.filter(fits[filter])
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
            ? 'grid items-start gap-x-6 gap-y-4 @5xl:grid-cols-[minmax(0,1fr)_22rem] @5xl:grid-rows-[auto_1fr]'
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
                      {visitor.name || t('Visitor without a name')}
                    </p>
                    <p className="field-hint">
                      {count(visitor.chosen, '{n} photo selected', '{n} photos selected')}
                      {' · '}
                      {visitor.sent_at
                        ? t('selection sent on {value}', { value: formatDay(visitor.sent_at) })
                        : visitor.earlier
                          ? t('selection not sent')
                          : t('selection not sent yet')}
                      {visitor.earlier ? ` · ${t('with the old link')}` : null}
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
          className="space-y-3 @5xl:col-start-1 @5xl:row-span-2 @5xl:row-start-1"
        >
          <h2 id="gallery-photos" className="text-title2">
            {t('Shared photos')}
          </h2>
          {gallery.photos.some(fits.chosen) || gallery.photos.some(fits.comments) ? (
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
                    comments={commentsOf(photo).length}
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
  onOpen,
}: {
  gallery: GalleryDetail
  photo: GalleryPhoto
  comments: number
  onOpen: () => void
}) {
  const chosen = photo.chosen_by.length
  const best = Math.max(0, ...photo.stars.map(([, stars]) => stars))
  const said = [
    chosen ? t('selected by {chosen}', { chosen }) : null,
    best ? t('{best} stars', { best }) : null,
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
            {best ? (
              <span className="badge badge--photo">
                <StarIcon filled className="h-3 w-3" /> {best}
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
