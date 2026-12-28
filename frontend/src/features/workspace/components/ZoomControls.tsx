import type { PointerEvent, ReactNode } from 'react'
import { MinusIcon, PlusIcon } from './icons'
import { formatPercent } from '../../../shared/format'
import { t } from '../../../shared/i18n'
import { fixed } from '../../../shared/language'

type Rect = { x: number; y: number; width: number; height: number }

const button =
  'inline-flex h-10 min-w-10 items-center justify-center text-[13px] font-semibold text-white hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white disabled:opacity-40'

/** Zoom buttons, and while zoomed in a small picture that marks and moves the visible part. */
export function ZoomControls({
  zoom,
  minZoom,
  maxZoom,
  realZoom = null,
  closeZoom = 2.5,
  step,
  onZoom,
  visible,
  onMove,
  ratio,
  photoOnly = false,
  onPhotoOnlyChange,
  children,
}: {
  zoom: number
  minZoom: number
  maxZoom: number
  /** Where every pixel of the photo is one of the screen. Null while its size is not known. */
  realZoom?: number | null
  /** Where the button in the middle leads from the whole photo. */
  closeZoom?: number
  step: number
  onZoom: (zoom: number) => void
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
}) {
  const zoomed = zoom > minZoom + 0.001
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onMove((event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height)
  }
  const closeName =
    realZoom === closeZoom
      ? t('Show at {percent}', { percent: formatPercent(1) })
      : t('Look closely')
  const shown = realZoom ? formatPercent(zoom / realZoom) : zoomed ? `${fixed(zoom, 1)}×` : t('Fit')
  const percent = (value: number) => `${value * 100}%`
  return (
    <div data-keep-clear className="absolute bottom-3 right-3 z-20 flex flex-col items-end gap-2">
      {zoomed ? (
        <div
          data-testid="zoom-overview"
          className="relative cursor-pointer touch-none overflow-hidden rounded-md bg-black/60 shadow-lg ring-1 ring-black/30"
          style={{ aspectRatio: ratio, width: Math.min(160, 160 * ratio) }}
          onPointerDown={(event) => {
            event.preventDefault()
            event.currentTarget.setPointerCapture?.(event.pointerId)
            move(event)
          }}
          onPointerMove={(event) => {
            if (event.buttons) move(event)
          }}
        >
          {children}
          <span
            className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_999px_rgba(0,0,0,0.45)]"
            style={{
              left: percent(visible.x),
              top: percent(visible.y),
              width: percent(visible.width),
              height: percent(visible.height),
            }}
          />
        </div>
      ) : null}
      <div
        role="group"
        aria-label={t('Zoom')}
        className="flex overflow-hidden rounded-full bg-black/60"
      >
        <button
          type="button"
          aria-label={t('Zoom out')}
          title={t('Zoom out (−)')}
          disabled={!zoomed}
          onClick={() => onZoom(zoom / step)}
          className={button}
        >
          <MinusIcon className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={`${shown}, ${zoomed ? t('Fit the photo') : closeName}`}
          title={zoomed ? t('Fit the photo (Z)') : t('{action} (Z)', { action: closeName })}
          onClick={() => onZoom(zoomed ? minZoom : closeZoom)}
          className={`${button} min-w-14 tabular-nums`}
        >
          {shown}
        </button>
        <button
          type="button"
          aria-label={t('Zoom in')}
          title={t('Zoom in (+)')}
          disabled={zoom >= maxZoom - 0.001}
          onClick={() => onZoom(zoom * step)}
          className={button}
        >
          <PlusIcon className="h-4 w-4" aria-hidden="true" />
        </button>
        {onPhotoOnlyChange ? (
          <button
            type="button"
            aria-label={t('Only the photo')}
            aria-pressed={photoOnly}
            title={photoOnly ? t('Show the controls (F)') : t('Only the photo (F)')}
            onClick={() => onPhotoOnlyChange(!photoOnly)}
            className={button}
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
