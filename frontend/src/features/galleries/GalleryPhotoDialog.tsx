import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '../workspace/components/icons'
import ZoomablePhoto from '../hub/components/ZoomablePhoto'
import { galleryPhotoUrl, type GalleryDetail } from '../../shared/api/galleries'
import { t } from '../../shared/i18n'
import { trapTab } from '../../shared/trapTab'
import { Shapes } from '../../visitor/Shapes'
import { Comments, Composer } from '../../visitor/Talk'
import type { GalleryWork } from './useGalleryWork'

/** One shared photo, with what visitors said about it. */
export function GalleryPhotoDialog({
  gallery,
  number,
  work,
  onOpen,
  onClose,
}: {
  gallery: GalleryDetail
  number: number
  work: GalleryWork
  onOpen: (number: number) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const index = gallery.photos.findIndex((photo) => photo.number === number)
  const photo = gallery.photos[index]
  const comments = useMemo(
    () =>
      gallery.comments
        .filter((comment) => comment.number === number)
        .map((comment) => ({ ...comment, mine: comment.by_owner })),
    [gallery.comments, number]
  )
  const placed = comments
    .filter(({ shape }) => shape)
    .map(({ id, shape, done }, at) => ({ key: id, label: String(at + 1), shape: shape!, done }))
  const labels = new Map(placed.map(({ key, label }) => [key, label]))

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => before?.focus({ preventScroll: true })
  }, [])

  const step = (delta: 1 | -1) => {
    const next = gallery.photos[index + delta]
    if (!next) return
    setActive(null)
    onOpen(next.number)
  }
  const neighbour = (delta: 1 | -1) => {
    const other = gallery.photos[index + delta]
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
  const chosenBy = photo.chosen_by.map((name) => name || t('Visitors'))
  const arrow = 'btn btn--photo absolute top-1/2 z-10 w-control -translate-y-1/2 px-0'

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo {value} of {length}', {
        value: index + 1,
        length: gallery.photos.length,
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
            <span className="rounded-full bg-photo-control px-3 py-1 text-caption tabular-nums">
              {t('{value} of {length}', { value: index + 1, length: gallery.photos.length })}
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
        {index < gallery.photos.length - 1 ? (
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
            {photo.stars.map(([name, stars]) => (
              <p key={name}>{t('{name}: {stars} of 5 stars', { name, stars })}</p>
            ))}
            {photo.note ? <p className="whitespace-pre-line break-words">{photo.note}</p> : null}
          </div>
          {gallery.on_host ? (
            comments.length ? (
              <Comments
                comments={comments}
                labels={labels}
                active={active}
                onActivate={setActive}
                actions={work.commentActions}
              />
            ) : (
              <p className="field-hint">{t('No comments.')}</p>
            )
          ) : null}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            {gallery.project_id ? (
              <Link to={`/projects/${gallery.project_id}`} className="btn btn--secondary">
                {t('Open the project')}
              </Link>
            ) : null}
            {gallery.on_host ? (
              <button
                type="button"
                disabled={work.busy || (gallery.cover ?? gallery.photos[0].number) === number}
                onClick={() => work.setCover(number)}
                className="btn btn--secondary"
              >
                {t('Use as cover')}
              </button>
            ) : null}
            <button
              type="button"
              disabled={work.busy}
              onClick={() => {
                work.remove(number)
                const next = gallery.photos[index + 1] ?? gallery.photos[index - 1]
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
        {gallery.on_host && gallery.published ? (
          <div className="safe-bottom border-t border-border">
            <div className="p-4 max-lg:py-3">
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
