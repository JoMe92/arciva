import { useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ChevronRightIcon, MinusIcon, PlusIcon } from './icons'
import { PHOTO_ZOOM_STEP } from '../../../shared/photoPixels'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

type Rect = { x: number; y: number; width: number; height: number }

const button =
  'inline-flex h-10 min-w-10 items-center justify-center text-[13px] font-semibold text-white hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white disabled:opacity-40'

type SinglePhoto = {
  /** The photo-only button stays available while a preview is missing. */
  canZoom?: boolean
  minZoom: number
  maxZoom: number
  /** Where every pixel of the photo is one of the screen. Null while its size is not known. */
  realZoom?: number | null
  /** Where the button in the middle leads from the whole photo. */
  closeZoom?: number
  /** The visible part, as fractions of the photo. */
  visible: Rect
  /** Puts this point of the photo, as fractions, in the middle. */
  onMove: (x: number, y: number) => void
  ratio: number
  /** Everything but the photo is hidden. */
  photoOnly?: boolean
  onPhotoOnlyChange?: (photoOnly: boolean) => void
  /** The small picture. */
  children: ReactNode
}

type ZoomProps = {
  compact?: boolean
  zoom: number
  onZoom: (zoom: number) => void
} & (SinglePhoto | { onFitAll: () => void; onPan: (dx: number, dy: number) => void })

/** A half-screen step keeps a common area visible for orientation. */
function PanView({ move, inline }: { move: (dx: number, dy: number) => void; inline: boolean }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const directions = [
    { key: 'ArrowLeft', label: t('Look left'), dx: -1, dy: 0, turn: 'rotate-180' },
    { key: 'ArrowUp', label: t('Look up'), dx: 0, dy: -1, turn: '-rotate-90' },
    { key: 'ArrowDown', label: t('Look down'), dx: 0, dy: 1, turn: 'rotate-90' },
    { key: 'ArrowRight', label: t('Look right'), dx: 1, dy: 0, turn: '' },
  ]
  return (
    <div
      data-open={open}
      className="peer flex shrink-0 items-center gap-1"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (!open || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
        const direction = directions.find(({ key }) => key === event.key)
        if (direction) move(direction.dx, direction.dy)
        else if (event.key === 'Escape') {
          setOpen(false)
          trigger.current?.focus({ preventScroll: true })
        } else return
        event.preventDefault()
        event.stopPropagation()
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={t('Move the view')}
        title={t('Move the view')}
        aria-expanded={open}
        className="icon-button icon-button--photo"
        onClick={() => setOpen(!open)}
      >
        <svg
          viewBox="0 0 24 24"
          className="h-5 w-5"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4M18 8l4 4-4 4" />
        </svg>
      </button>
      {open ? (
        <div
          role="group"
          aria-label={t('Move the view')}
          className={
            inline
              ? 'flex gap-1'
              : 'absolute right-0 bottom-full z-10 mb-1 flex gap-1 rounded-full bg-black/80'
          }
        >
          {directions.map(({ key, label, dx, dy, turn }) => (
            <button
              type="button"
              key={key}
              aria-label={label}
              title={label}
              className="icon-button icon-button--photo"
              onClick={() => move(dx, dy)}
            >
              <ChevronRightIcon className={`h-5 w-5 ${turn}`} aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** A comparison has one set of buttons, without an overview of any one photo. */
export function ZoomControls(props: ZoomProps) {
  const { zoom, onZoom, compact = false } = props
  const comparing = 'onFitAll' in props
  const photo = comparing ? null : props
  const minZoom = photo?.minZoom ?? 1
  const maxZoom = photo?.maxZoom ?? Infinity
  const realZoom = photo?.realZoom ?? null
  const closeZoom = photo?.closeZoom ?? 2.5
  const photoOnly = photo?.photoOnly ?? false
  const onPhotoOnlyChange = photo?.onPhotoOnlyChange
  const showZoom = photo?.canZoom !== false && !(compact && photoOnly)
  const zoomed = zoom > minZoom + 0.001
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    photo?.onMove((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
  }
  const closeName =
    realZoom === closeZoom
      ? t('Show at {percent}', { percent: formatPercent(1) })
      : t('Look closely')
  const toggle = comparing
    ? { name: t('Fit the photos'), title: t('Fit the photos (0)'), run: props.onFitAll }
    : {
        name: zoomed ? t('Fit the photo') : closeName,
        title: zoomed ? t('Fit the photo (Z)') : t('{action} (Z)', { action: closeName }),
        run: () => onZoom(zoomed ? minZoom : closeZoom),
      }
  const shown = realZoom
    ? formatPercent(zoom / realZoom)
    : zoomed || compact
      ? `${fixed(zoom, 1)}×`
      : t('Fit')
  const middleName = `${shown}, ${toggle.name}`
  const iconButton = compact ? 'icon-button icon-button--photo' : button
  const onlyName = compact && photoOnly ? t('Show the controls') : t('Only the photo')
  const percent = (value: number) => `${value * 100}%`
  return (
    <div
      data-keep-clear
      className={
        comparing && compact
          ? 'relative z-20 max-sm:col-span-full max-sm:row-start-2 max-sm:justify-self-center'
          : `absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2 ${compact && photoOnly ? 'safe-bottom safe-x' : ''}`
      }
    >
      {showZoom && zoomed && photo && !compact ? (
        <div
          data-testid="zoom-overview"
          className="relative cursor-pointer touch-none overflow-hidden rounded-md bg-black/60 shadow-lg ring-1 ring-black/30"
          style={{ aspectRatio: photo.ratio, width: Math.min(160, 160 * photo.ratio) }}
          onPointerDown={(event) => {
            event.preventDefault()
            event.currentTarget.setPointerCapture?.(event.pointerId)
            move(event)
          }}
          onPointerMove={(event) => {
            if (event.buttons) move(event)
          }}
        >
          {photo.children}
          <span
            className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.45)]"
            style={{
              left: percent(photo.visible.x),
              top: percent(photo.visible.y),
              width: percent(photo.visible.width),
              height: percent(photo.visible.height),
            }}
          />
        </div>
      ) : null}
      <div
        className={`relative flex items-center gap-1 ${compact && !comparing ? 'phone-bar' : ''}`}
      >
        {showZoom && zoomed ? (
          <PanView
            inline={compact && comparing}
            move={
              'onPan' in props
                ? props.onPan
                : (dx, dy) => {
                    const { x, y, width, height } = props.visible
                    props.onMove(x + (width * (1 + dx)) / 2, y + (height * (1 + dy)) / 2)
                  }
            }
          />
        ) : null}
        <div
          className={
            compact && comparing
              ? 'flex items-center gap-1 peer-data-[open=true]:hidden'
              : compact
                ? 'flex items-center gap-1'
                : 'flex overflow-hidden rounded-full bg-black/60'
          }
        >
          {showZoom ? (
            <div
              role="group"
              aria-label={t('Zoom')}
              className={compact ? 'flex items-center gap-1' : 'flex'}
            >
              <button
                type="button"
                aria-label={t('Zoom out')}
                title={t('Zoom out (−)')}
                disabled={!zoomed}
                onClick={() => onZoom(zoom / PHOTO_ZOOM_STEP)}
                className={iconButton}
              >
                <MinusIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={middleName}
                title={compact ? middleName : toggle.title}
                onClick={toggle.run}
                className={
                  compact
                    ? 'btn btn--photo min-w-control px-2 tabular-nums'
                    : `${button} min-w-14 tabular-nums`
                }
              >
                {shown}
              </button>
              <button
                type="button"
                aria-label={t('Zoom in')}
                title={t('Zoom in (+)')}
                disabled={zoom >= maxZoom - 0.001}
                onClick={() => onZoom(zoom * PHOTO_ZOOM_STEP)}
                className={iconButton}
              >
                <PlusIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          {onPhotoOnlyChange ? (
            <button
              type="button"
              aria-label={onlyName}
              aria-pressed={compact ? undefined : photoOnly}
              title={
                compact
                  ? onlyName
                  : photoOnly
                    ? t('Show the controls (F)')
                    : t('Only the photo (F)')
              }
              onClick={() => onPhotoOnlyChange(!photoOnly)}
              className={iconButton}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {photoOnly ? (
                  <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
                ) : (
                  <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                )}
              </svg>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
