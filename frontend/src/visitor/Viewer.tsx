import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ZoomablePhoto from '../features/hub/components/ZoomablePhoto'
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  FrameIcon,
} from '../features/workspace/components/icons'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { useDialogFocus } from '../shared/hooks/useDialogFocus'
import { CommentIcon, DownloadIcon } from '../shared/icons/FeedbackIcons'
import { count, t } from '../shared/i18n'
import { trapTab } from '../shared/trapTab'
import { canSelect, photoUrl, type Gallery, type Photo, type ShapeKind } from './api'
import { SaveStatus } from './SaveStatus'
import { Shapes, type Placed } from './Shapes'
import { Stars } from './Stars'
import { Comments, Composer, usePhotoDraft, type PhotoDrafts } from './Talk'
import type { Visit } from './useGallery'

const copyId = (photo: Photo) => `${photo.number}@${photo.version}`

/** One photo with everything that can be said about it. */
export function Viewer({
  visit,
  drafts,
  gallery,
  photos,
  number,
  onOpen,
  onClose,
}: {
  visit: Visit
  drafts: PhotoDrafts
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
  useDialogFocus(dialogRef)
  /** So that the keys mean the photo again, and not the button that was clicked last. */
  const handleClick = (event: React.MouseEvent) => {
    // Without a mouse or a finger, the button keeps the focus.
    if (event.detail > 0 && document.activeElement?.tagName === 'BUTTON') dialogRef.current?.focus()
  }
  const [photoOnly, setPhotoOnly] = useState(false)
  const [talking, setTalking] = useState(false)
  const [tool, setTool] = useState<ShapeKind | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const changePhotoOnly = (only: boolean) => {
    // A single tap may be confirmed after the dialog for the name has opened.
    if (visit.asksName) return
    dialogRef.current?.focus({ preventScroll: true })
    if (only) setTool(null)
    setPhotoOnly(only)
  }

  const index = photos.findIndex((photo) => photo.number === number)
  const photo = gallery.photos.find((other) => other.number === number) ?? gallery.photos[0]
  const photoDraft = usePhotoDraft(drafts, photo)
  const shape = photoDraft.staleMark ? null : photoDraft.draft.shape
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
    setActive(null)
    onOpen(next.number)
  }
  const neighbour = (delta: 1 | -1) => {
    const other = photos[index + delta]
    return other ? { id: copyId(other), src: photoUrl(token, other, 'thumb') } : null
  }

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
      if (photoOnly) changePhotoOnly(false)
      else if (tool) setTool(null)
      else if (compact && talking) setTalking(false)
      else close()
    } else if (writing) return trapTab(event, dialogRef.current)
    else if (event.key.toLowerCase() === 'f') {
      if (!event.repeat) changePhotoOnly(!photoOnly)
    } else if (photoOnly && event.key === 'Tab') changePhotoOnly(false)
    else if (event.key === 'ArrowRight') step(1)
    else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === ' ' && event.target === dialogRef.current) {
      if (!photoOnly && canSelect(gallery) && !event.repeat) toggle()
    } else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }

  // A button that is disabled after it was pressed drops the focus, and the keys with it.
  useEffect(() => {
    if (visit.asksName) return
    const catchFocus = (event: KeyboardEvent) => {
      if (event.target !== document.body || !dialogRef.current) return
      dialogRef.current.focus()
      event.stopPropagation()
      dialogRef.current.dispatchEvent(new KeyboardEvent('keydown', event))
    }
    window.addEventListener('keydown', catchFocus)
    return () => window.removeEventListener('keydown', catchFocus)
  }, [visit.asksName])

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
  const sender = gallery.sender?.trim()
  const photoAction = compact ? 'icon-button icon-button--photo' : 'btn btn--photo'
  const commentLabel = comments.length
    ? count(comments.length, '{n} comment', '{n} comments')
    : t('Comment on this photo')

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo {value} of {length}', { value: index + 1, length: photos.length })}
      aria-description={photoOnly ? t('Tap the photo or press F to show the controls.') : undefined}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onClick={handleClick}
      className={`fixed inset-0 z-(--layer-popover) flex bg-photo-backdrop text-on-photo focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${compact ? 'flex-col' : 'flex-row'}`}
    >
      <div className="relative min-h-0 min-w-0 flex-1">
        <ZoomablePhoto
          assetId={copyId(photo)}
          name={t('Photo {value}', { value: photo.number })}
          placeholder={photoUrl(token, photo, 'thumb')}
          preview={photoUrl(token, photo, 'preview')}
          previous={neighbour(-1)}
          next={neighbour(1)}
          onSwipe={step}
          photoOnly={photoOnly}
          onPhotoOnlyChange={changePhotoOnly}
          clickToShow
          controls={false}
          overlay={(zoom) =>
            photoOnly ? null : (
              <Shapes
                placed={shape ? [...placed, { key: 'new', label: '+', shape }] : placed}
                active={shape ? 'new' : active}
                onActivate={(key) => {
                  setActive(Number(key))
                  setTalking(true)
                }}
                tool={tool}
                onDrawn={(drawn) => {
                  photoDraft.update((now) => ({
                    ...now,
                    shape: drawn,
                    markVersion: photo.version,
                    arrived: false,
                  }))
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
        {photoOnly ? null : (
          <div className="safe-top safe-x pointer-events-none absolute inset-0 z-(--layer-raised) flex flex-col">
            <div className="flex flex-wrap items-center gap-2 p-2">
              <div className="flex max-w-full flex-1 items-center gap-2">
                <span
                  className="badge badge--photo whitespace-nowrap tabular-nums"
                  aria-live="polite"
                >
                  {t('{value} of {length}', { value: index + 1, length: photos.length })}
                </span>
                {sender ? (
                  <span className="min-w-0 flex-1">
                    <span className="badge badge--photo max-w-full">
                      <span className="truncate">{sender}</span>
                    </span>
                  </span>
                ) : null}
              </div>
              <div className="ml-auto flex gap-2 *:pointer-events-auto">
                {gallery.downloads && !gallery.downloads_paused ? (
                  <a
                    href={photoUrl(token, photo, 'download')}
                    download
                    aria-label={t('Download')}
                    title={t('Download')}
                    className={photoAction}
                  >
                    <DownloadIcon className={compact ? 'h-5 w-5' : 'h-4 w-4'} />
                    {compact ? null : t('Download')}
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => changePhotoOnly(true)}
                  aria-label={t('Only the photo')}
                  title={t('Only the photo (F)')}
                  aria-keyshortcuts="F"
                  className={photoAction}
                >
                  <FrameIcon className={compact ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
                  {compact ? null : t('Only the photo')}
                </button>
                <button
                  type="button"
                  onClick={close}
                  aria-label={t('Close')}
                  title={t('Close')}
                  className="icon-button icon-button--photo"
                >
                  <CloseIcon className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
            </div>
            {!tool ? (
              <div className="flex flex-1 items-center px-2 *:pointer-events-auto">
                {index > 0 ? (
                  <button
                    type="button"
                    onClick={() => step(-1)}
                    aria-label={t('Previous photo')}
                    title={t('Previous photo (←)')}
                    className="icon-button icon-button--photo"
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
                    className="icon-button icon-button--photo ml-auto"
                  >
                    <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        )}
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
      </div>

      {compact && !photoOnly ? <SaveStatus visit={visit} /> : null}
      {!hasTools ? null : showsPanel ? (
        <aside
          hidden={photoOnly}
          inert={photoOnly}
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
                title={t('Close comments')}
                className="icon-button icon-button--plain"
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
          {!compact ? <SaveStatus visit={visit} /> : null}
          <div className={`min-h-0 flex-1 overflow-y-auto p-4 ${compact ? 'pt-0' : ''}`}>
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
            <div className={`border-t border-border px-4 ${compact ? 'py-3' : 'py-4'}`}>
              <Composer
                filled={false}
                key={photo.number}
                label={t('Comment on this photo')}
                tool={tool}
                photoDraft={photoDraft}
                onTool={setTool}
                onSend={(text, mark) => visit.comment(photo, text, mark)}
              />
            </div>
          ) : null}
        </aside>
      ) : photoOnly ? null : (
        <div className="safe-bottom safe-x">
          <div className="flex flex-col items-center justify-center gap-2 p-2 sm:flex-row sm:flex-wrap">
            {stars}
            <div className="flex max-w-full flex-wrap items-center justify-center gap-2 empty:hidden">
              {chooseButton(true)}
              {canTalk || comments.length ? (
                <button
                  type="button"
                  onClick={() => setTalking(true)}
                  aria-label={commentLabel}
                  title={commentLabel}
                  className="btn btn--photo"
                >
                  <CommentIcon className="h-5 w-5" />
                  {comments.length ? <span className="tabular-nums">{comments.length}</span> : null}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
