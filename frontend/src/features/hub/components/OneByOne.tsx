import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import NoticeBar, { type Notice } from '../../../components/NoticeBar'
import { withBase } from '../../../shared/api/base'
import type { ImageHubAssetFilters } from '../../../shared/api/hub'
import VideoPlayer from '../../../shared/components/VideoPlayer'
import { countPhotos } from '../../../shared/countPhotos'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import type { Away } from '../../../shared/hooks/useSwipeAway'
import TrashIcon from '../../../shared/icons/TrashIcon'
import { PHOTO_ZOOM_STEP } from '../../../shared/photoPixels'
import { isDeleteKey } from '../../../shared/keyboard'
import { trapTab } from '../../../shared/trapTab'
import { count, t } from '../../../shared/i18n'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage } from '../../agent/agentSize'
import { useAgentOpen, useTellAgent } from '../../agent/agentStore'
import { DiscardNote } from '../../ai/discard'
import { UndoIcon } from '../../workspace/components/EditActions'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from '../../workspace/components/icons'
import { suggestsDiscard } from '../discardPhotos'
import type { HubTile } from '../types'
import { useOneByOne } from '../useOneByOne'
import { photoDateLabel } from '../utils'
import ZoomablePhoto, { type ZoomHandle } from './ZoomablePhoto'

const pictureOf = (tile: HubTile | undefined) => {
  if (!tile) return null
  const { asset_id: id, preview_url, grid_url, thumb_url } = tile.primary
  const placeholder = withBase(grid_url ?? thumb_url)
  return { id, src: withBase(preview_url) ?? placeholder, placeholder }
}

/** The photos of a group one after the other: up keeps them, down moves them to the trash. */
export default function OneByOne({
  title,
  filters,
  onClose,
}: {
  title: string
  /** Has to stay the same object. */
  filters: ImageHubAssetFilters
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomHandle>(null)
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const asking = useAgentOpen()
  const [notice, setNotice] = useState<Notice | null>(null)
  const notify = useCallback((message: string) => setNotice({ message, failed: true }), [])
  const closeNotice = useCallback(() => setNotice(null), [])
  const [lean, setLean] = useState<Away | null>(null)
  const { current, previous, next, remaining, kept, trashed, last, problem, load, ...actions } =
    useOneByOne(filters, notify)
  const { decide, undo, step } = actions
  const photo = current?.primary
  useTellAgent(photo ? { photo_id: photo.asset_id, label: photo.original_filename } : null, 'over')

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => opener?.focus({ preventScroll: true })
  }, [])
  // The button that had the focus may be gone or disabled now, and with it the keys.
  useEffect(() => {
    if (document.activeElement === document.body) dialogRef.current?.focus({ preventScroll: true })
  })
  useEffect(() => {
    const url = withBase(next?.primary.preview_url)
    if (url) new Image().src = url
  }, [next])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation()
    // The arrow keys belong to a video that has the focus.
    const inVideo = event.target instanceof HTMLVideoElement
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z')
      undo()
    else if (event.ctrlKey || event.metaKey || event.altKey) return
    else if (event.key === 'Escape') onClose()
    else if (isDeleteKey(event.key)) decide('trash')
    else if (event.key === '+' || event.key === '=') zoomRef.current?.zoomBy(PHOTO_ZOOM_STEP)
    else if (event.key === '-') zoomRef.current?.zoomBy(1 / PHOTO_ZOOM_STEP)
    else if (event.key === '0') zoomRef.current?.zoomBy(0)
    else if (inVideo) return trapTab(event, dialogRef.current)
    else if (event.key === 'ArrowUp') decide('keep')
    else if (event.key === 'ArrowDown') decide('trash')
    else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === 'ArrowRight') step(1)
    else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }

  const sum = [
    t('{count} kept', { count: countPhotos(kept) }),
    t('{count} in the trash', { count: countPhotos(trashed) }),
  ].join(' · ')
  const picture = pictureOf(current)
  const stepButton =
    'absolute top-1/2 h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-photo-control text-on-photo disabled:opacity-30'
  // A phone is swiped, but a video needs the finger for itself.
  const showsSteps = !compact || photo?.type === 'VIDEO'

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal={!asking}
      aria-label={t('One by one: {title}', { title })}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="beside-assistant safe-top safe-bottom safe-x fixed inset-0 z-(--layer-popover) flex flex-col bg-photo-backdrop text-on-photo outline-none"
    >
      <div className="flex min-h-14 flex-shrink-0 items-center gap-2 px-2">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Back to the groups')}
          title={t('Back to the groups')}
          className="btn btn--photo w-control px-0"
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-body font-semibold">{title}</h2>
          <p className="truncate text-caption">
            {[
              photo && photoDateLabel(photo),
              remaining === null || !photo
                ? null
                : count(remaining, '{n} photo left', '{n} photos left'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <AgentButton onPhoto compact={compact || narrow} />
      </div>

      <div className="relative min-h-0 flex-1 overflow-hidden">
        {current && photo ? (
          <>
            {photo.type === 'VIDEO' ? (
              <VideoPlayer
                key={photo.asset_id}
                assetId={photo.asset_id}
                name={photo.original_filename}
                poster={withBase(photo.preview_url)}
              />
            ) : (
              <ZoomablePhoto
                workspace
                ref={zoomRef}
                assetId={photo.asset_id}
                name={photo.original_filename}
                placeholder={picture?.placeholder}
                preview={withBase(photo.preview_url)}
                width={photo.width}
                height={photo.height}
                previous={pictureOf(previous)}
                next={pictureOf(next)}
                onSwipe={step}
                onAway={(direction) => decide(direction === 'up' ? 'keep' : 'trash')}
                onLean={setLean}
              />
            )}
            {showsSteps ? (
              <>
                <button
                  type="button"
                  onClick={() => step(-1)}
                  disabled={!previous}
                  aria-label={t('Previous photo')}
                  title={t('Previous photo')}
                  className={`${stepButton} left-3 flex`}
                >
                  <ChevronLeftIcon className="h-6 w-6" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => step(1)}
                  disabled={!next}
                  aria-label={t('Next photo')}
                  title={t('Next photo')}
                  className={`${stepButton} right-3 flex`}
                >
                  <ChevronRightIcon className="h-6 w-6" aria-hidden="true" />
                </button>
              </>
            ) : null}
            {lean ? (
              <p
                aria-hidden="true"
                className={`pointer-events-none absolute left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-photo-control px-4 py-2 text-body font-semibold ${
                  lean === 'up' ? 'bottom-4' : 'top-4'
                }`}
              >
                {lean === 'up' ? (
                  <CheckIcon className="h-5 w-5" />
                ) : (
                  <TrashIcon className="h-5 w-5" />
                )}
                {lean === 'up' ? t('Keep') : t('Move to trash')}
              </p>
            ) : null}
          </>
        ) : problem ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-body">
            <p role="alert">{problem}</p>
            <button type="button" onClick={load} className="btn btn--photo border-white/40">
              {t('Try again')}
            </button>
          </div>
        ) : remaining === null ? (
          <p role="status" className="flex h-full items-center justify-center text-body">
            {t('Loading the photos…')}
          </p>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-body">
            <p className="text-headline">{t('That was the last photo')}</p>
            <p>{sum}</p>
            <button type="button" onClick={onClose} className="btn btn--photo">
              {t('Done')}
            </button>
          </div>
        )}
      </div>

      {photo && suggestsDiscard(photo) ? (
        <div className="flex-shrink-0 px-3 pt-3">
          <DiscardNote key={photo.asset_id} assetId={photo.asset_id} onPhoto />
        </div>
      ) : null}
      <div className="flex flex-shrink-0 flex-wrap items-center justify-center gap-2 p-3">
        <button
          type="button"
          onClick={() => decide('trash')}
          disabled={!current}
          title={t('Move to trash (Down)')}
          className="btn btn--photo"
        >
          <TrashIcon className="h-4 w-4" />
          {t('Move to trash')}
        </button>
        <button
          type="button"
          onClick={() => decide('keep')}
          disabled={!current}
          title={t('Keep (Up)')}
          className="btn btn--photo"
        >
          <CheckIcon className="h-4 w-4" aria-hidden="true" />
          {t('Keep')}
        </button>
        <button
          type="button"
          onClick={undo}
          disabled={!last}
          title={t('Undo (Ctrl + Z)')}
          className="btn btn--photo"
        >
          <UndoIcon className="h-4 w-4" aria-hidden="true" />
          {t('Undo')}
        </button>
      </div>
      {compact && photo && photo.type !== 'VIDEO' && !last ? (
        <p className="flex-shrink-0 px-4 pb-3 text-center text-footnote">
          {t('Swipe up to keep the photo, and down to move it to the trash.')}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {last ? sum : ''}
      </p>
      {notice ? <NoticeBar notice={notice} onClose={closeNotice} /> : null}
    </div>,
    document.body
  )
}
