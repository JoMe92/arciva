import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { pauseFor } from '../passing'
import { photoPixels } from '../layers/photoPixels'
import { clippedParts, highestTone, tonePath, type PhotoTones } from '../photoTones'
import { tonesOf, useShownTones } from '../shownPixels'
import type { PhotoAids } from '../usePhotoAids'
import { CheckIcon } from './icons'
import { t } from '../../../shared/i18n'
import { formatPercent } from '../../../shared/format'

/** Enough for the curves and the warning. */
const EDGE = 1200

/** The pixels on the screen: the newest render, or the preview of a photo without edits. */
export function useShownPixels(
  rendered: ImageData | null,
  previewUrl: string | null,
  enabled: boolean,
  photoId?: string
): ImageData | null {
  const [loaded, setLoaded] = useState<{ url: string; image: ImageData } | null>(null)
  const wanted = enabled && !rendered ? previewUrl : null
  useEffect(() => {
    if (!wanted) return
    let current = true
    const read = () =>
      void photoPixels(wanted, EDGE).then(
        (image) => current && setLoaded({ url: wanted, image }),
        (error) => console.error('The pixels of the photo could not be read', error)
      )
    const pause = photoId ? pauseFor(photoId) : 0
    const timer = pause ? setTimeout(read, pause) : undefined
    if (!pause) read()
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [photoId, wanted])
  if (!enabled) return null
  return rendered ?? (loaded?.url === wanted ? loaded.image : null)
}

const percent = (part: number) =>
  part === 0
    ? formatPercent(0)
    : part < 0.001
      ? `< ${formatPercent(0.001, 1)}`
      : formatPercent(part, part < 0.1 ? 1 : 0)

const CHANNELS = [
  { name: 'red', color: '#ff5a4f' },
  { name: 'green', color: '#4fd06a' },
  { name: 'blue', color: '#5b8cff' },
] as const

/** The brightness of a photo, on a dark ground. */
export function ToneCurves({
  tones,
  only,
  className = 'h-16 w-full',
}: {
  className?: string
  tones: PhotoTones | null
  /** Without it, all three colors. */
  only?: (typeof CHANNELS)[number]['name']
}) {
  const highest = tones ? highestTone(tones) : 1
  return (
    <svg
      viewBox="0 0 256 100"
      preserveAspectRatio="none"
      className={`block ${className}`}
      role="img"
      aria-label={t('Histogram, from dark to bright')}
    >
      <path
        d="M64 0V100M128 0V100M192 0V100"
        stroke="#ffffff"
        strokeOpacity="0.2"
        vectorEffect="non-scaling-stroke"
      />
      {tones
        ? CHANNELS.filter(({ name }) => !only || name === only).map(({ name, color }) => (
            <path
              key={name}
              d={tonePath(tones[name], highest)}
              fill={color}
              fillOpacity="0.75"
              style={{ mixBlendMode: 'screen' }}
            />
          ))
        : null}
    </svg>
  )
}

/** The histogram on a photo, with the warning for lost highlights and shadows. */
export function PhotoTonesPanel({
  image,
  aids,
  onToggle,
  compact,
  withButton = true,
}: {
  image: ImageData | null
  aids: PhotoAids
  onToggle: (aid: keyof PhotoAids) => void
  compact: boolean
  /** Whether a button on the photo opens it. */
  withButton?: boolean
}) {
  const tones = image && aids.histogram ? tonesOf(image) : null
  const place = `absolute left-3 z-20 ${compact ? 'top-3' : 'bottom-3'}`
  if (!aids.histogram) {
    if (!withButton) return null
    return (
      <button
        type="button"
        aria-label={t('Show the histogram')}
        title={t('Histogram (H)')}
        onClick={() => onToggle('histogram')}
        className={`${place} btn btn--photo w-control px-0`}
      >
        <HistogramIcon />
      </button>
    )
  }
  return (
    <div
      role="group"
      aria-label={t('Brightness of the photo')}
      className={`${place} w-56 overflow-hidden rounded-card bg-photo-control text-on-photo`}
    >
      <ToneCurves tones={tones} />
      <div className="flex justify-between gap-2 px-3 pt-1 text-caption tabular-nums">
        <LostParts tones={tones} />
      </div>
      <div className="flex items-center justify-between pl-1">
        <MarkButton on={aids.clipping} onToggle={() => onToggle('clipping')} />
        <button
          type="button"
          aria-label={t('Hide the histogram')}
          title={t('Hide (H)')}
          onClick={() => onToggle('histogram')}
          className="btn btn--photo btn--compact bg-transparent px-3"
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </div>
  )
}

function LostParts({ tones }: { tones: PhotoTones | null }) {
  return (
    <>
      <span className="whitespace-nowrap">
        {t('Black {word}', { word: tones ? percent(tones.shadows) : '–' })}
      </span>
      <span className="whitespace-nowrap">
        {t('White {word}', { word: tones ? percent(tones.highlights) : '–' })}
      </span>
    </>
  )
}

function MarkButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={t('Marks white places in red and black ones in blue (J)')}
      onClick={onToggle}
      className="btn btn--photo btn--compact gap-2 bg-transparent px-2"
    >
      <span
        aria-hidden="true"
        className={`grid h-4 w-4 place-items-center rounded border border-on-photo ${on ? 'bg-on-photo text-photo-backdrop' : ''}`}
      >
        {on ? <CheckIcon className="h-3 w-3" /> : null}
      </span>
      {t('Mark in photo')}
    </button>
  )
}

/** The histogram above the tools, where nothing covers the photo. */
export function HistogramBar({
  facts,
  marked,
  onMark,
}: {
  /** How the photo was taken. */
  facts?: string | null
  marked: boolean
  onMark: () => void
}) {
  const { open, tones } = useShownTones()
  if (!open) return null
  return (
    <div role="group" aria-label={t('Brightness of the photo')} className="histogram-bar">
      <ToneCurves tones={tones} className="histogram-bar__curves" />
      <div className="histogram-bar__values">
        <LostParts tones={tones} />
        <MarkButton on={marked} onToggle={onMark} />
      </div>
      {/* Also without them, so that the tools keep their place from photo to photo. */}
      <p className="histogram-bar__facts" title={facts ?? undefined}>
        {facts}
      </p>
    </div>
  )
}

export function HistogramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
      <path d="M3 20v-3l3-2 3-7 3 4 3-8 3 9 3 4v3z" />
    </svg>
  )
}

/** Marks the places without detail. Lies on the photo and is as large. */
export function ClippingShade({ image }: { image: ImageData }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.width = image.width
    canvas.height = image.height
    canvas.getContext('2d')?.putImageData(clippedParts(image), 0, 0)
  }, [image])
  return (
    <canvas
      ref={canvasRef}
      data-testid="clipping-shade"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}
