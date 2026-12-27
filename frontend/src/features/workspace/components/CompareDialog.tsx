import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import { trapTab } from '../../../shared/trapTab'
import { AgentButton } from '../../agent/Agent'
import { useAgentOpen, useTellAgent } from '../../agent/agentStore'
import ZoomablePhoto, { WHOLE, type ZoomHandle } from '../../hub/components/ZoomablePhoto'
import { quickFixStateToPayload, type QuickFixState } from '../quickFixState'
import type { Photo } from '../types'
import { StarIcon } from './Common'
import { ChevronLeftIcon, MinusIcon, PlusIcon } from './icons'
import { count, t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

export const MAX_COMPARED = 4
const ZOOM_STEP = 1.5

type Patch = Partial<Pick<Photo, 'rating' | 'picked' | 'rejected'>>

const roundButton = 'icon-button icon-button--photo'
/** Pick and reject carry their colour when they are set, as in `CullingBar`. */
const flagButton =
  'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/10'

/** Two to four photos at once, all magnified at the same place. */
export function CompareDialog({
  photos,
  adjustments,
  onChange,
  onRemove,
  onClose,
}: {
  photos: Photo[]
  adjustments: Record<string, QuickFixState | undefined>
  onChange: (id: string, patch: Patch) => void
  /** Takes a photo out of the comparison only. */
  onRemove: (id: string) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomHandle>(null)
  const { compact } = useCompactLayout()
  const [view, setView] = useState(WHOLE)
  const asking = useAgentOpen()
  useTellAgent(
    {
      selected: photos.map(({ id }) => id),
      label: t('{length} compared photos', { length: photos.length }),
    },
    'over'
  )

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => previous?.focus({ preventScroll: true })
  }, [])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // The shortcuts of the project are for the photos behind.
    event.stopPropagation()
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') onClose()
    else if (event.key === '+' || event.key === '=') zoomRef.current?.zoomBy(ZOOM_STEP)
    else if (event.key === '-') zoomRef.current?.zoomBy(1 / ZOOM_STEP)
    else if (event.key === '0') zoomRef.current?.zoomBy(0)
    else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }

  // Below each other on upright screens. Four are two by two, or in a row on low ones.
  const layout =
    photos.length === 4
      ? 'grid-cols-2 grid-rows-2 short:grid-cols-4 short:grid-rows-1'
      : photos.length === 3
        ? 'portrait:grid-rows-3 landscape:grid-cols-3'
        : 'portrait:grid-rows-2 landscape:grid-cols-2'

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal={!asking}
      aria-label={t('Compare photos')}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="beside-assistant safe-top safe-bottom safe-x fixed inset-0 z-[70] flex flex-col bg-[#161513] text-white outline-none"
    >
      <div className="flex h-14 flex-shrink-0 items-center gap-2 px-2 short:h-11">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Back to the project')}
          title={t('Back to the project')}
          className={roundButton}
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
          {t('Compare {length} photos', { length: photos.length })}
        </h2>
        {compact ? null : (
          <button
            type="button"
            onClick={() => zoomRef.current?.zoomBy(1 / ZOOM_STEP)}
            aria-label={t('Zoom out')}
            title={t('Zoom out (-)')}
            className={roundButton}
          >
            <MinusIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setView(WHOLE)}
          aria-label={t('Fit the photos')}
          title={t('Fit the photos (0)')}
          className="btn btn--photo min-w-16 px-3 tabular-nums"
        >
          {view.zoom > 1.001 ? `${fixed(view.zoom, 1)}×` : t('Fit')}
        </button>
        {compact ? null : (
          <button
            type="button"
            onClick={() => zoomRef.current?.zoomBy(ZOOM_STEP)}
            aria-label={t('Zoom in')}
            title={t('Zoom in (+)')}
            className={roundButton}
          >
            <PlusIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <div className={`grid min-h-0 flex-1 gap-1 ${layout}`}>
        {photos.map((photo, index) => {
          const state = adjustments[photo.id]
          const payload = state && photo.hasEdits ? quickFixStateToPayload(state) : null
          return (
            <section
              key={photo.id}
              aria-label={photo.name}
              className="@container flex min-h-0 min-w-0 flex-col bg-black/40"
            >
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <div className={`absolute inset-0 ${photo.rejected ? 'opacity-35' : ''}`}>
                  <ZoomablePhoto
                    ref={index ? undefined : zoomRef}
                    assetId={photo.id}
                    name={photo.name}
                    placeholder={photo.thumbSrc}
                    // Only the small picture has the adjustments. The real pixels follow.
                    preview={payload ? photo.thumbSrc : photo.previewSrc}
                    previewComplete={!payload}
                    adjustments={payload}
                    width={photo.pixelWidth}
                    height={
                      photo.pixelWidth && photo.aspectRatio
                        ? photo.pixelWidth / photo.aspectRatio
                        : null
                    }
                    view={view}
                    onViewChange={setView}
                    controls={false}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(photo.id)}
                  aria-label={t('Take {name} out of the comparison', { name: photo.name })}
                  title={t('Take out of the comparison')}
                  className={`${roundButton} absolute right-1 top-1`}
                >
                  <CrossIcon className="h-5 w-5" />
                </button>
              </div>
              {/* In a narrow column the flags are in a row below the stars. */}
              <div className="flex flex-shrink-0 flex-wrap items-center gap-x-1 px-2 py-0.5">
                <span className="hidden min-w-0 flex-1 truncate text-xs text-white/70 @lg:block">
                  {photo.name}
                </span>
                <div
                  role="group"
                  aria-label={t('Rating')}
                  className="flex w-full justify-center @min-[19rem]:w-auto"
                >
                  {([1, 2, 3, 4, 5] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      // The current rating again removes it.
                      onClick={() =>
                        onChange(photo.id, { rating: photo.rating === value ? 0 : value })
                      }
                      aria-label={count(value, 'Rate {n} star', 'Rate {n} stars')}
                      aria-pressed={photo.rating >= value}
                      className={`flex h-11 w-9 min-w-0 items-center justify-center ${photo.rating >= value ? 'text-[#E0A27F]' : 'text-white/45'}`}
                    >
                      <StarIcon filled={photo.rating >= value} className="h-5 w-5" />
                    </button>
                  ))}
                </div>
                <div className="mx-auto flex gap-1 @min-[19rem]:mr-0">
                  <button
                    type="button"
                    aria-label={t('Pick')}
                    title={t('Pick')}
                    aria-pressed={photo.picked}
                    onClick={() => onChange(photo.id, { picked: !photo.picked })}
                    className={`${flagButton} ${photo.picked ? 'bg-[#1F7A50] hover:bg-[#1F7A50]' : ''}`}
                  >
                    <TickIcon className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    aria-label={t('Reject')}
                    title={t('Reject')}
                    aria-pressed={photo.rejected}
                    onClick={() => onChange(photo.id, { rejected: !photo.rejected })}
                    className={`${flagButton} ${photo.rejected ? 'bg-[#B42318] hover:bg-[#B42318]' : ''}`}
                  >
                    <CrossIcon className="h-5 w-5" />
                  </button>
                </div>
              </div>
            </section>
          )
        })}
      </div>
    </div>,
    document.body
  )
}

const line = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
} as const

function TickIcon({ className }: { className: string }) {
  return (
    <svg {...line} className={className}>
      <path d="m5 12.5 4.500 4.500L19 7.500" />
    </svg>
  )
}

function CrossIcon({ className }: { className: string }) {
  return (
    <svg {...line} className={className}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}
