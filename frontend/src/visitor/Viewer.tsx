import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ZoomablePhoto from '../features/hub/components/ZoomablePhoto'
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
} from '../features/workspace/components/icons'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { CommentIcon, DownloadIcon } from '../shared/icons/FeedbackIcons'
import { count, t } from '../shared/i18n'
import { trapTab } from '../shared/trapTab'
import { canSelect, photoUrl, type Gallery, type Photo, type Shape, type ShapeKind } from './api'
import { Shapes, type Placed } from './Shapes'
import { Stars } from './Stars'
import { Comments, Composer } from './Talk'
import type { Visit } from './useGallery'

/** One photo with everything that can be said about it. */
export function Viewer({
  visit,
  gallery,
  photos,
  number,
  onOpen,
  onClose,
}: {
  visit: Visit
  gallery: Gallery
  /** Those of the present filter, which the arrows go through. */
  photos: Photo[]
  number: number
  onOpen: (number: number) => void
  onClose: () => void
}) {
  const { token } = visit
  const { compact } = useCompactLayout()
  const dialogRef = useRef<HTMLDivElement>(null)
  /** So that the keys mean the photo again, and not the button that was clicked last. */
  const handleClick = (event: React.MouseEvent) => {
    // Without a mouse or a finger, the button keeps the focus.
    if (event.detail > 0 && document.activeElement?.tagName === 'BUTTON') dialogRef.current?.focus()
  }
  const [photoOnly, setPhotoOnly] = useState(false)
  const [talking, setTalking] = useState(false)
  const [tool, setTool] = useState<ShapeKind | null>(null)
  const [shape, setShape] = useState<Shape | null>(null)
  const [active, setActive] = useState<number | null>(null)

  const index = photos.findIndex((photo) => photo.number === number)
  const photo = gallery.photos.find((other) => other.number === number) ?? gallery.photos[0]
  const locked = !!gallery.me?.sent
  const comments = useMemo(
    () => gallery.comments.filter((comment) => comment.number === number),
    [gallery.comments, number]
  )
  const placed = useMemo<Placed[]>(
    () =>
      comments
        .filter(({ version }) => version == null || version === photo.version)
        .flatMap(({ id, shape, done }) => (shape ? [{ key: id, label: '', shape, done }] : []))
        .map((place, at) => ({ ...place, label: String(at + 1) })),
    [comments, photo.version]
  )
  const labels = useMemo(
    () => new Map(placed.map(({ key, label }) => [Number(key), label])),
    [placed]
  )

  const toggle = () => void visit.mark(photo, { chosen: !photo.chosen })
  const step = (delta: 1 | -1) => {
    const next = photos[index + delta]
    if (!next) return
    setTool(null)
    setShape(null)
    setActive(null)
    onOpen(next.number)
  }
  const neighbour = (delta: 1 | -1) => {
    const other = photos[index + delta]
    return other ? { id: String(other.number), src: photoUrl(token, other, 'thumb') } : null
  }

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => before?.focus({ preventScroll: true })
  }, [])
  const latestOnClose = useRef(onClose)
  useEffect(() => {
    latestOnClose.current = onClose
  })
  useEffect(() => {
    // The back button of a phone closes the photo, not the gallery.
    window.history.pushState({ photo: true }, '')
    const handleBack = () => latestOnClose.current()
    window.addEventListener('popstate', handleBack)
    return () => window.removeEventListener('popstate', handleBack)
  }, [])
  const close = () => window.history.back()

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // The dialog for the name lies above and has its own keys.
    if (!dialogRef.current?.contains(event.target as Node)) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const writing = (event.target as HTMLElement).tagName === 'TEXTAREA'
    if (event.key === 'Escape') {
      if (tool) setTool(null)
      else if (compact && talking) setTalking(false)
      else close()
    } else if (writing) return trapTab(event, dialogRef.current)
    else if (event.key === 'ArrowRight') step(1)
    else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === ' ' && event.target === dialogRef.current) {
      if (canSelect(gallery) && !event.repeat) toggle()
    } else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }

  // A button that is disabled after it was pressed drops the focus, and the keys with it.
  useEffect(() => {
    const catchFocus = (event: KeyboardEvent) => {
      if (event.target !== document.body || !dialogRef.current) return
      dialogRef.current.focus()
      event.stopPropagation()
      dialogRef.current.dispatchEvent(new KeyboardEvent('keydown', event))
    }
    window.addEventListener('keydown', catchFocus)
    return () => window.removeEventListener('keydown', catchFocus)
  }, [])

  const canTalk = gallery.comments_allowed
  const hasTools =
    gallery.selection || canSelect(gallery) || gallery.stars || canTalk || comments.length > 0
  const showsPanel = !compact || talking
  const chooseButton = (dark: boolean) =>
    gallery.selection || canSelect(gallery) ? (
      <button
        type="button"
        aria-pressed={photo.chosen}
        disabled={locked}
        onClick={toggle}
        title={compact ? undefined : t('Select (Space)')}
        className={`btn ${photo.chosen ? 'btn--primary' : dark ? 'btn--photo' : 'btn--secondary'}`}
      >
        {photo.chosen ? <CheckIcon className="h-4 w-4" aria-hidden="true" /> : null}
        {photo.chosen ? t('Selected') : t('Select')}
      </button>
    ) : null
  const stars = gallery.stars ? (
    <Stars
      value={photo.stars}
      disabled={locked}
      onChange={(value) => void visit.mark(photo, { stars: value })}
    />
  ) : null
  const bar = `transition-opacity duration-(--duration-fast) ${
    photoOnly && !tool ? 'pointer-events-none opacity-0' : ''
  }`
  const arrow = 'btn btn--photo absolute top-1/2 z-10 w-control -translate-y-1/2 px-0'

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo {value} of {length}', { value: index + 1, length: photos.length })}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
      className="fixed inset-0 z-(--layer-popover) flex flex-col bg-photo-backdrop text-on-photo outline-none lg:flex-row"
    >
      <div className="relative min-h-0 min-w-0 flex-1">
        <ZoomablePhoto
          assetId={String(photo.number)}
          name={t('Photo {value}', { value: photo.number })}
          placeholder={photoUrl(token, photo, 'thumb')}
          preview={photoUrl(token, photo, 'preview')}
          previous={neighbour(-1)}
          next={neighbour(1)}
          onSwipe={step}
          photoOnly={photoOnly}
          onPhotoOnlyChange={setPhotoOnly}
          controls={false}
          overlay={(zoom) =>
            photoOnly && !tool ? null : (
              <Shapes
                placed={shape ? [...placed, { key: 'new', label: '+', shape }] : placed}
                active={shape ? 'new' : active}
                onActivate={(key) => {
                  setActive(Number(key))
                  setTalking(true)
                }}
                tool={tool}
                onDrawn={(drawn) => {
                  setShape(drawn)
                  setTool(null)
                  setTalking(true)
                }}
                width={photo.width}
                height={photo.height}
                zoom={zoom}
              />
            )
          }
        />
        <div className={`safe-top safe-x pointer-events-none absolute inset-x-0 top-0 z-10 ${bar}`}>
          <div className="flex items-center gap-2 p-3 *:pointer-events-auto">
            <span className="badge badge--photo tabular-nums">
              {t('{value} of {length}', { value: index + 1, length: photos.length })}
            </span>
            <span className="pointer-events-none! flex-1" />
            {gallery.downloads && !gallery.downloads_paused ? (
              <a href={photoUrl(token, photo, 'download')} download className="btn btn--photo">
                <DownloadIcon className="h-4 w-4" />
                {t('Download')}
              </a>
            ) : null}
            <button
              type="button"
              onClick={close}
              aria-label={t('Close')}
              title={t('Close')}
              className="btn btn--photo w-control px-0"
            >
              <CloseIcon className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
        {visit.notice ? (
          <p
            role="alert"
            className="message message--danger pointer-events-none absolute inset-x-3 bottom-3 z-10"
          >
            {visit.notice}
          </p>
        ) : null}
        {tool ? (
          <p
            role="status"
            className="pointer-events-none absolute inset-x-0 bottom-4 z-10 text-center text-body"
          >
            <span className="rounded-full bg-photo-control px-4 py-2">
              {tool === 'point'
                ? t('Tap the place you mean')
                : tool === 'line'
                  ? t('Draw on the photo')
                  : t('Drag over the place you mean')}
            </span>
          </p>
        ) : null}
        {index > 0 && !tool ? (
          <button
            type="button"
            onClick={() => step(-1)}
            aria-label={t('Previous photo')}
            title={t('Previous photo (←)')}
            className={`${arrow} left-3 max-lg:hidden`}
          >
            <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
        {index < photos.length - 1 && !tool ? (
          <button
            type="button"
            onClick={() => step(1)}
            aria-label={t('Next photo')}
            title={t('Next photo (→)')}
            className={`${arrow} right-3 max-lg:hidden`}
          >
            <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {!hasTools ? null : showsPanel ? (
        <aside
          className={`flex flex-col bg-surface text-text ${
            compact
              ? 'sheet-in safe-bottom h-[56dvh] border-t border-border rounded-t-dialog short:h-[70dvh]'
              : 'w-88 border-l border-border'
          }`}
        >
          {compact ? (
            <header className="flex items-center justify-between py-1 pl-4 pr-1">
              <h2 className="min-w-0 flex-1 truncate text-headline">{t('Comments')}</h2>
              {chooseButton(false)}
              <button
                type="button"
                onClick={() => {
                  setTalking(false)
                  setTool(null)
                }}
                aria-label={t('Close comments')}
                className="btn btn--plain w-control px-0"
              >
                <CloseIcon className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>
          ) : gallery.selection || gallery.stars || canSelect(gallery) ? (
            <div className="space-y-2 border-b border-border p-4">
              <div className="grid">{chooseButton(false)}</div>
              <div className="flex justify-center text-primary">{stars}</div>
              {locked ? (
                <p className="field-hint text-center">{t('Your selection was sent.')}</p>
              ) : null}
            </div>
          ) : null}
          <div className="min-h-0 flex-1 overflow-y-auto p-4 max-lg:pt-0">
            {comments.length ? (
              <Comments
                comments={comments}
                labels={labels}
                active={active}
                onActivate={setActive}
                onTakeBack={visit.takeBack}
                actions={({ version }) =>
                  version != null && version !== photo.version ? (
                    <p className="field-hint mt-1">{t('On an earlier version of this photo')}</p>
                  ) : null
                }
              />
            ) : (
              <p className="py-4 text-center text-body text-text-muted">
                {canTalk
                  ? t('No comments yet. Write one, or mark a place on the photo.')
                  : t('No comments.')}
              </p>
            )}
          </div>
          {canTalk ? (
            <div className="border-t border-border p-4 max-lg:py-3">
              <Composer
                filled={false}
                key={photo.number}
                label={t('Comment on this photo')}
                tool={tool}
                shape={shape}
                onTool={setTool}
                onShape={setShape}
                onSend={async (text) => {
                  const sent = await visit.comment(photo, text, shape)
                  if (sent) setShape(null)
                  return sent
                }}
              />
            </div>
          ) : null}
        </aside>
      ) : (
        <div className="safe-bottom safe-x">
          <div className="flex items-center justify-between gap-1 p-2 [&>.btn]:flex-shrink-0 [&>.btn]:px-4">
            {/* Stays when a tap hides the rest, because it is what most have come for. */}
            {chooseButton(true)}
            <div className={`min-w-0 ${bar}`}>{stars}</div>
            {canTalk || comments.length ? (
              <button
                type="button"
                onClick={() => setTalking(true)}
                aria-label={
                  comments.length
                    ? count(comments.length, '{n} comment', '{n} comments')
                    : t('Comment on this photo')
                }
                className={`btn btn--photo ${bar}`}
              >
                <CommentIcon className="h-5 w-5" />
                {comments.length ? <span className="tabular-nums">{comments.length}</span> : null}
              </button>
            ) : null}
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
