import type { PointerEvent, ReactNode } from 'react'
import { MinusIcon, PlusIcon } from './icons'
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
} & (SinglePhoto | { onFitAll: () => void })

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
      className={comparing && compact ? undefined : `absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2 ${compact && photoOnly ? 'safe-bottom safe-x' : ''}`}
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
        className={
          compact ? 'phone-bar flex items-center gap-1' : 'flex overflow-hidden rounded-full bg-black/60'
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
              compact ? onlyName : photoOnly ? t('Show the controls (F)') : t('Only the photo (F)')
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
  )
}
