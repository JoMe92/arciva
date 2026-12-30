import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import PhotoFlags from '../../../components/PhotoFlags'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import { PHOTO_ZOOM_STEP } from '../../../shared/photoPixels'
import { trapTab } from '../../../shared/trapTab'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage } from '../../agent/agentSize'
import { useAgentOpen, useTellAgent } from '../../agent/agentStore'
import { WHOLE, type ZoomHandle } from '../../hub/components/ZoomablePhoto'
import type { EditSource } from '../edits/projectEdits'
import ProjectPhoto from './ProjectPhoto'
import type { Photo } from '../types'
import { RatingStars } from './Common'
import { ChevronLeftIcon } from './icons'
import { ZoomControls } from './ZoomControls'
import { t } from '../../../shared/i18n'

export const MAX_COMPARED = 4

type Patch = Partial<Pick<Photo, 'rating' | 'picked' | 'rejected'>>

const roundButton = 'icon-button icon-button--photo'

/** Two to four photos at once, all magnified at the same place. */
export function CompareDialog({
  photos,
  adjustments,
  onChange,
  onRemove,
  onClose,
}: {
  photos: Photo[]
  adjustments: EditSource
  onChange: (id: string, patch: Patch) => void
  /** Takes a photo out of the comparison only. */
  onRemove: (id: string) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomHandle>(null)
  const removeButtons = useRef<(HTMLButtonElement | null)[]>([])
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const [view, setView] = useState(WHOLE)
  const asking = useAgentOpen()
  useTellAgent(
    {
      // The assistant works on the server, which does not know photos of the phone.
      selected: photos.flatMap(({ id, onPhone }) => (onPhone ? [] : id)),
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
    else if (event.key === '+' || event.key === '=') zoomRef.current?.zoomBy(PHOTO_ZOOM_STEP)
    else if (event.key === '-') zoomRef.current?.zoomBy(1 / PHOTO_ZOOM_STEP)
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
      className="beside-assistant safe-top safe-bottom safe-x fixed inset-0 z-(--layer-popover) flex flex-col bg-photo-backdrop text-on-photo outline-none"
    >
      <div
        className={`flex h-14 flex-shrink-0 items-center px-2 short:h-11 ${compact ? 'phone-bar gap-1 max-sm:grid max-sm:h-auto max-sm:grid-cols-[auto_minmax(0,1fr)_auto]' : 'gap-2'}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Back to the project')}
          title={t('Back to the project')}
          className={roundButton}
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <h2
          className={`min-w-0 flex-1 ${compact ? 'phone-title phone-title--project' : 'truncate text-sm font-semibold'}`}
        >
          {t('Compare {length} photos', { length: photos.length })}
        </h2>
        {compact ? (
          <ZoomControls
            compact
            zoom={view.zoom}
            onZoom={(next) => zoomRef.current?.zoomBy(next / view.zoom)}
            onFitAll={() => setView(WHOLE)}
            onPan={(dx, dy) => zoomRef.current?.panBy(dx, dy)}
          />
        ) : null}
        <AgentButton onPhoto compact={compact || narrow} />
      </div>

      <div className={`grid min-h-0 flex-1 gap-1 ${layout}`}>
        {photos.map((photo, index) => {
          return (
            <section
              key={photo.id}
              aria-label={photo.name}
              className="@container flex min-h-0 min-w-0 flex-col"
            >
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <ProjectPhoto
                  ref={index ? undefined : zoomRef}
                  photo={photo}
                  state={adjustments.get(photo.id)}
                  view={view}
                  onViewChange={setView}
                  workspace
                  dimmed={photo.rejected}
                  controls={false}
                />
                <button
                  type="button"
                  ref={(button) => {
                    removeButtons.current[index] = button
                  }}
                  onClick={({ currentTarget }) => {
                    // With two panes the whole dialog closes and restores its opener.
                    if (photos.length > 2 && document.activeElement === currentTarget) {
                      const next = index + 1 < photos.length ? index + 1 : index - 1
                      removeButtons.current[next]?.focus()
                    }
                    onRemove(photo.id)
                  }}
                  aria-label={t('Take {name} out of the comparison', { name: photo.name })}
                  title={t('Take out of the comparison')}
                  className={`${roundButton} absolute right-1 top-1`}
                >
                  <CrossIcon className="h-5 w-5" />
                </button>
                {!compact && index === photos.length - 1 ? (
                  <ZoomControls
                    zoom={view.zoom}
                    onZoom={(next) => zoomRef.current?.zoomBy(next / view.zoom)}
                    onFitAll={() => setView(WHOLE)}
                    onPan={(dx, dy) => zoomRef.current?.panBy(dx, dy)}
                  />
                ) : null}
              </div>
              {/* A 178 px column fits three stars and one flag per row. */}
              <div className="flex shrink-0 items-center justify-center py-0.5 @lg:gap-1 @lg:px-2">
                <span className="hidden min-w-0 flex-1 truncate text-xs text-on-photo/70 @lg:block">
                  {photo.name}
                </span>
                <RatingStars
                  compare
                  rating={photo.rating}
                  onRate={(rating) => onChange(photo.id, { rating })}
                />
                <PhotoFlags
                  place="comparison"
                  value={photo}
                  onChange={(patch) => onChange(photo.id, patch)}
                />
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

function CrossIcon({ className }: { className: string }) {
  return (
    <svg {...line} className={className}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}
