import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { listAssetProjects } from '../../shared/api/assets'
import { Link } from 'react-router-dom'
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../workspace/components/icons'
import ZoomablePhoto from '../hub/components/ZoomablePhoto'
import { matchesReview, photoVersion, visitorLabel } from './ClientFeedbackFilters'
import { galleryPhotoUrl, type ClientFilter, type GalleryDetail } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'
import { trapTab } from '../../shared/trapTab'
import { Shapes } from '../../visitor/Shapes'
import { Comments, Composer } from '../../visitor/Talk'
import { EarlierComments, forOwner } from './EarlierComments'
import type { GalleryWork } from './useGalleryWork'

/** One shared photo, with what visitors said about it. */
export function GalleryPhotoDialog({
  gallery,
  number,
  photos = gallery.photos,
  project = gallery.project_id,
  criteria,
  work,
  onOpen,
  onClose,
}: {
  gallery: GalleryDetail
  number: number
  photos?: GalleryDetail['photos']
  project?: string | null
  criteria?: ClientFilter
  work: GalleryWork
  onOpen: (number: number) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const index = photos.findIndex((photo) => photo.number === number)
  const photo = photos[index]
  const projects = useQuery({
    queryKey: ['asset-projects', photo?.asset_id],
    queryFn: ({ signal }) => listAssetProjects(photo.asset_id, signal),
    enabled: !!photo && gallery.feedback_revision !== undefined,
    retry: false,
  })
  const filtered =
    criteria &&
    (criteria.visitor != null ||
      criteria.stars != null ||
      criteria.chosen ||
      criteria.comment ||
      criteria.marked)
  const matching = new Set(
    photo?.reviews?.filter((r) => filtered && matchesReview(r, criteria)).map((r) => r.visitor)
  )
  const comments = gallery.comments
    .filter((c) => c.number === number)
    .map((comment) => {
      const row = forOwner(comment)
      const visitor = comment.visitor_id
      const match =
        visitor != null &&
        matching.has(visitor) &&
        (!criteria?.marked || !!comment.shape) &&
        (criteria?.comment !== 'open' || !comment.done) &&
        (criteria?.comment !== 'done' || comment.done)
      return { ...row, name: visitor == null ? row.name : visitorLabel(gallery, visitor), match }
    })
    .sort((a, b) => Number(b.match) - Number(a.match))
  const byId = new Map(comments.map((comment) => [comment.id, comment]))
  // Coordinates from an earlier crop are shown in the project editor, which can map them.
  const placed = comments
    .filter(({ shape, version }) => shape && (version == null || version === photo?.version))
    .map(({ id, shape, done }, at) => ({ key: id, label: String(at + 1), shape: shape!, done }))
  const labels = new Map(placed.map(({ key, label }) => [key, label]))

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => before?.focus({ preventScroll: true })
  }, [])

  const step = (delta: 1 | -1) => {
    const next = photos[index + delta]
    if (!next) return
    setActive(null)
    onOpen(next.number)
  }
  const neighbour = (delta: 1 | -1) => {
    const other = photos[index + delta]
    return other
      ? { id: String(other.number), src: galleryPhotoUrl(gallery.id, other, 'thumb') }
      : null
  }
  const handleKeyDown = (event: React.KeyboardEvent) => {
    const writing = (event.target as HTMLElement).tagName === 'TEXTAREA'
    if (event.key === 'Escape') onClose()
    else if (!writing && event.key === 'ArrowRight') step(1)
    else if (!writing && event.key === 'ArrowLeft') step(-1)
    else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }
  if (!photo) return null
  const chosenBy =
    photo.reviews?.filter((r) => r.chosen).map((r) => visitorLabel(gallery, r.visitor)) ??
    photo.chosen_by.map((name) => name || t('Visitors'))
  const ratings = photo.reviews
    ?.filter((r) => r.stars)
    .sort((a, b) => Number(matching.has(b.visitor)) - Number(matching.has(a.visitor)))
  // A gallery made from the library has no source project. The file may since
  // have been added to one, or removed from the project it came from.
  const source = project && (!projects.data || projects.data.some((p) => p.project_id === project))
  const arrow = 'btn btn--photo absolute top-1/2 z-10 w-control -translate-y-1/2 px-0'

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo {value} of {length}', {
        value: index + 1,
        length: photos.length,
      })}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-(--layer-popover) flex flex-col bg-photo-backdrop text-on-photo outline-none lg:flex-row"
    >
      <div className="relative h-[44dvh] min-w-0 flex-shrink-0 lg:h-auto lg:flex-1">
        <ZoomablePhoto
          assetId={String(photo.number)}
          name={t('Photo {value}', { value: photo.number })}
          placeholder={galleryPhotoUrl(gallery.id, photo, 'thumb')}
          preview={galleryPhotoUrl(gallery.id, photo, 'preview')}
          previous={neighbour(-1)}
          next={neighbour(1)}
          onSwipe={step}
          photoOnly={false}
          onPhotoOnlyChange={() => undefined}
          controls={false}
          overlay={(zoom) => (
            <Shapes
              placed={placed}
              active={active}
              onActivate={(key) => setActive(Number(key))}
              tool={null}
              onDrawn={() => undefined}
              width={photo.width}
              height={photo.height}
              zoom={zoom}
            />
          )}
        />
        <div className="safe-top safe-x pointer-events-none absolute inset-x-0 top-0 z-10">
          <div className="flex items-center justify-between p-3 *:pointer-events-auto">
            <span className="badge badge--photo tabular-nums">
              {t('{value} of {length}', { value: index + 1, length: photos.length })}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('Close')}
              title={t('Close')}
              className="btn btn--photo w-control px-0"
            >
              <CloseIcon className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        {index > 0 ? (
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label={t('Previous photo')}
            title={t('Previous photo (←)')}
            className={`${arrow} left-3`}
          >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
        {index < photos.length - 1 ? (
          <button
            type="button"
            onClick={() => step(1)}
            aria-label={t('Next photo')}
            title={t('Next photo (→)')}
            className={`${arrow} right-3`}
          >
            <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <aside className="flex min-h-0 flex-1 flex-col bg-surface text-text lg:w-88 lg:flex-none lg:border-l lg:border-border">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          <div className="space-y-1 text-body">
            {chosenBy.length ? (
              <p>{t('Selected by {names}', { names: chosenBy.join(', ') })}</p>
            ) : (
              <p className="text-text-muted">{t('Not selected')}</p>
            )}
            {/* Two visitors can have the same name. */}
            {ratings
              ? ratings.map((row) => (
                  <div key={row.visitor}>
                    <p className="break-words">
                      {t('{name}: {stars} of 5 stars', {
                        name: visitorLabel(gallery, row.visitor),
                        stars: row.stars,
                      })}
                      {matching.has(row.visitor) ? (
                        <span className="badge ml-2">{t('Matches filter')}</span>
                      ) : null}
                    </p>
                    {row.version != null ? (
                      <p className="field-hint">{photoVersion(row.version, photo.version)}</p>
                    ) : null}
                  </div>
                ))
              : photo.stars.map(([name, stars], place) => (
                  <p key={place}>{t('{name}: {stars} of 5 stars', { name, stars })}</p>
                ))}
            {photo.note ? <p className="whitespace-pre-line break-words">{photo.note}</p> : null}
          </div>
          {comments.length ? (
            <Comments
              comments={comments}
              labels={labels}
              active={active}
              onActivate={setActive}
              actions={(comment) => {
                const source = byId.get(comment.id)
                return (
                  <>
                    {source?.match ? <span className="badge">{t('Matches filter')}</span> : null}
                    {source?.version != null ? (
                      <p className="field-hint">{photoVersion(source.version, photo.version)}</p>
                    ) : null}
                    {source?.shape && !labels.has(comment.id) ? (
                      <p className="field-hint">
                        {t('This place was marked on an earlier version of the photo.')}
                      </p>
                    ) : null}
                    {work.commentActions(comment)}
                  </>
                )
              }}
            />
          ) : (
            <p className="field-hint">{t('No comments.')}</p>
          )}
          <EarlierComments comments={comments} />
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {source ? (
              <Link
                to={`/projects/${project}`}
                state={{ photo: photo.asset_id, feedback: criteria }}
                className="btn btn--secondary"
              >
                {t('Open the project')}
              </Link>
            ) : (
              projects.data?.map(({ project_id, name }) => (
                <Link
                  key={project_id}
                  to={`/projects/${project_id}`}
                  state={{
                    photo: photo.asset_id,
                    feedback: criteria && { ...criteria, mine: undefined },
                  }}
                  className="btn btn--secondary max-w-full"
                >
                  <span className="truncate">{t('Open in {project}', { project: name })}</span>
                </Link>
              ))
            )}
            <button
              type="button"
              disabled={work.busy || (gallery.cover ?? gallery.photos[0].number) === number}
              onClick={() => work.setCover(number)}
              className="btn btn--secondary"
            >
              {t('Use as cover')}
            </button>
            <button
              type="button"
              disabled={work.busy}
              onClick={() => {
                work.remove(number)
                const next = photos[index + 1] ?? photos[index - 1]
                if (next) onOpen(next.number)
                else onClose()
              }}
              className="btn btn--danger-plain"
            >
              {t('Remove from the gallery')}
            </button>
          </div>
          {work.error ? (
            <p role="alert" className="message message--danger">
              {work.error}
            </p>
          ) : null}
        </div>
        {gallery.published ? (
          <div className="safe-bottom border-t border-border">
            <div className="p-4 max-lg:py-3">
              <p className="field-hint mb-2">
                {t('All visitors with the current link can read this answer.')}
              </p>
              <Composer
                key={number}
                label={t('Answer about this photo')}
                onSend={(text) => work.answer(number, text)}
              />
            </div>
          </div>
        ) : null}
      </aside>
    </div>,
    document.body
  )
}
