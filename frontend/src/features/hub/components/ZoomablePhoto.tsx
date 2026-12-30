import React, { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { preferPreview } from '../../../shared/imageQueue'
import { usePreviewNeighbours } from '../../../shared/hooks/usePreviewNeighbours'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import { SwipeNeighbours, type SwipeNeighbour } from '../../../shared/components/SwipeNeighbours'
import { DOUBLE_TAP_MS, useSingleTap } from '../../../shared/hooks/useSingleTap'
import { useSwipeAway, type Away } from '../../../shared/hooks/useSwipeAway'
import { useSwipeTrack } from '../../../shared/hooks/useSwipeTrack'
import { PREVIEW_LONG_EDGE, useSharpPart } from '../../../shared/hooks/useSharpPart'
import { canReadPhonePart, fetchPhonePart } from '../../../shared/api/phonePart'
import {
  boxOfPart,
  exactRatio,
  onPixel,
  PHOTO_ZOOM_STEP,
  snappedZoom,
  useOrigin,
} from '../../../shared/photoPixels'
import { ZoomControls } from '../../workspace/components/ZoomControls'
import { t } from '../../../shared/i18n'
import { photoGroundClass } from '../../../shared/photoGround'

type Point = { x: number; y: number }
/** How much the photo is magnified, and how far its middle is from that of the screen. */
export type View = Point & { zoom: number }

export type ZoomHandle = {
  /** 0 shows the whole photo. */
  zoomBy: (factor: number) => void
  panBy: (x: number, y: number) => void
}

export const WHOLE: View = { zoom: 1, x: 0, y: 0 }
const TAP_DISTANCE = 10
const DOUBLE_TAP_DISTANCE = 40
const TAP_ZOOM = 2.5

/** A photo as large as possible, that can be magnified down to its pixels. */
export default function ZoomablePhoto({
  assetId,
  name,
  placeholder,
  preview,
  width,
  height,
  previous,
  next,
  onSwipe,
  onAway,
  onLean,
  photoOnly,
  onPhotoOnlyChange,
  clickToShow = false,
  adjustments = null,
  previewComplete = true,
  onPhone = false,
  onLoaded,
  view: sharedView,
  onViewChange,
  workspace = false,
  dimmed = false,
  controls,
  overlay,
  ref,
}: {
  assetId: string
  name: string
  placeholder?: string | null
  preview?: string | null
  /** Pixels of the original. */
  width?: number | null
  height?: number | null
  /** The photos beside this one. */
  previous?: SwipeNeighbour | null
  next?: SwipeNeighbour | null
  onSwipe?: (delta: 1 | -1) => void
  /** The finger has moved the photo out of the picture, or would do so now. */
  onAway?: (direction: Away) => void
  onLean?: (direction: Away | null) => void
  /** Everything but the photo is hidden. A tap changes that. */
  photoOnly?: boolean
  onPhotoOnlyChange?: (photoOnly: boolean) => void
  /** A viewer without zoom controls also needs a way back with the mouse. */
  clickToShow?: boolean
  /** What the photo looks like, for its real pixels. */
  adjustments?: object | null
  /** False if the preview is so small that the real pixels are always needed. */
  previewComplete?: boolean
  /** Only the phone has this photo. Never request it from a server. */
  onPhone?: boolean
  /** Tells the size of the preview, once it is there. */
  onLoaded?: (size: { width: number; height: number }) => void
  /** For several photos that are magnified together. */
  view?: View
  onViewChange?: React.Dispatch<React.SetStateAction<View>>
  /** Presentations and embedded viewers supply their own ground. */
  workspace?: boolean
  /** A rejected shot fades without dimming its surroundings or messages. */
  dimmed?: boolean
  /** Show the zoom buttons. By default only wide layouts have room for them. */
  controls?: boolean
  /** Lies on the photo and moves with it. It is told how much the photo is magnified. */
  overlay?: (zoom: number) => React.ReactNode
  ref?: React.Ref<ZoomHandle>
}) {
  const { compact } = useCompactLayout()
  const singleTap = useSingleTap(() => onPhotoOnlyChange?.(!photoOnly))
  const areaRef = useRef<HTMLDivElement>(null)
  const [area, setArea] = useState({ width: 0, height: 0 })
  const [loaded, setLoaded] = useState<{
    width: number
    height: number
    src: typeof preview
  } | null>(null)
  const [ownView, setOwnView] = useState(WHOLE)
  const view = sharedView ?? ownView
  const setView = onViewChange ?? setOwnView
  const [moving, setMoving] = useState(false)
  // Another photo is shown as a whole. The fingers may already be on it.
  const [shownId, setShownId] = useState(assetId)
  if (shownId !== assetId) {
    setShownId(assetId)
    setOwnView(WHOLE)
    setLoaded(null)
  }
  usePreviewNeighbours(Boolean(loaded && loaded.src === preview), next?.src, previous?.src)
  const trackRef = useRef<HTMLDivElement>(null)
  const { swiping, ...swipe } = useSwipeTrack({
    trackRef,
    photoId: assetId,
    hasPrevious: !!previous,
    hasNext: !!next,
    onStep: (delta) => onSwipe?.(delta),
  })
  const away = useSwipeAway({ trackRef, photoId: assetId, onAway, onLean })

  useLayoutEffect(() => {
    const node = areaRef.current
    if (!node) return
    const measure = () => setArea({ width: node.clientWidth, height: node.clientHeight })
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const known = loaded ?? (width && height ? { width, height } : null)
  // The preview has the shape from before the edits. Only their picture knows the new one.
  const look = previewComplete ? '' : JSON.stringify([assetId, adjustments])
  const [finished, setFinished] = useState<{ look: string; ratio: number } | null>(null)
  const ratio =
    look && finished?.look === look
      ? finished.ratio
      : known
        ? exactRatio(known.width / known.height, width && height ? { width, height } : null)
        : area.width / area.height || 1
  const fitWidth = Math.min(area.width, area.height * ratio)
  const fitHeight = fitWidth / ratio
  const density = window.devicePixelRatio
  const realZoom = fitWidth && width ? width / (fitWidth * density) : null
  const maxZoom = Math.max(4, realZoom ?? 1)

  /** Never beyond the edges, also after the screen was turned. */
  const inside = ({ zoom, x, y }: View): View => {
    const limited = Math.min(maxZoom, Math.max(1, zoom))
    const keep = (value: number, size: number, space: number) => {
      const limit = Math.max(0, (size * limited - space) / 2)
      return Math.min(limit, Math.max(-limit, value))
    }
    return {
      zoom: limited,
      x: keep(x, fitWidth, area.width),
      y: keep(y, fitHeight, area.height),
    }
  }
  const limited = inside(view)
  const { zoom, ...wanted } = inside({ ...limited, zoom: snappedZoom(limited.zoom, realZoom) })
  const zoomed = zoom > 1.001
  // A partial preview can need an overlay even when the photo fits.
  const origin = useOrigin(zoomed || !previewComplete ? areaRef : null)
  /** A magnified photo begins at a whole pixel of the screen, or it would be blurred. */
  const shownAt = (value: number, space: number, size: number, start: number) => {
    const edge = (space - size * zoom) / 2
    return zoomed ? onPixel(edge + value, start) - edge : value
  }
  const x = shownAt(wanted.x, area.width, fitWidth, origin.x)
  const y = shownAt(wanted.y, area.height, fitHeight, origin.y)

  /** Zooms so that what was at `from` is at `to`, on the screen. */
  const zoomBy = (factor: number, from?: Point, to = from) => {
    const box = areaRef.current?.getBoundingClientRect()
    if (!box) return
    const middle = { x: box.left + box.width / 2, y: box.top + box.height / 2 }
    const start = from ?? middle
    const end = to ?? middle
    setView((previous) => {
      const old = inside(previous)
      const next = Math.min(maxZoom, Math.max(1, old.zoom * factor))
      const real = next / old.zoom
      return inside({
        zoom: next,
        x: end.x - middle.x - (start.x - middle.x - old.x) * real,
        y: end.y - middle.y - (start.y - middle.y - old.y) * real,
      })
    })
  }
  const panBy = (dx: number, dy: number) =>
    setView((previous) =>
      inside({
        zoom: previous.zoom,
        x: previous.x - (dx * area.width) / 2,
        y: previous.y - (dy * area.height) / 2,
      })
    )
  useImperativeHandle(ref, () => ({ zoomBy, panBy }))

  const latestZoomBy = useRef(zoomBy)
  useLayoutEffect(() => {
    latestZoomBy.current = zoomBy
  })
  // Not `onWheel`, which cannot keep the browser from zooming the whole page.
  useEffect(() => {
    const node = areaRef.current
    if (!node) return
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      if (!event.deltaY) return
      // Two fingers on a trackpad send many small steps.
      const small = event.ctrlKey && Math.abs(event.deltaY) < 20
      const step = event.deltaY < 0 ? PHOTO_ZOOM_STEP : 1 / PHOTO_ZOOM_STEP
      const factor = small ? Math.exp(-event.deltaY / 100) : step
      latestZoomBy.current(factor, { x: event.clientX, y: event.clientY })
    }
    node.addEventListener('wheel', handleWheel, { passive: false })
    return () => node.removeEventListener('wheel', handleWheel)
  }, [])

  const pointers = useRef(new Map<number, Point>())
  /** Where a single finger or the mouse began, until it turns out to be something else. */
  const single = useRef<Point | null>(null)
  const lastTap = useRef<(Point & { time: number }) | null>(null)
  const span = () => {
    const [a, b] = Array.from(pointers.current.values())
    return {
      distance: Math.hypot(a.x - b.x, a.y - b.y),
      middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    }
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || pointers.current.size === 2) return
    singleTap.cancel()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const point = { x: event.clientX, y: event.clientY }
    pointers.current.set(event.pointerId, point)
    single.current = pointers.current.size === 1 ? point : null
    setMoving(true)
    if (!single.current) {
      swipe.cancel()
      away.cancel()
    } else if (onSwipe && !zoomed && event.pointerType === 'touch') {
      swipe.start(point, event.timeStamp)
      away.start(point, event.timeStamp)
    }
  }
  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const before = pointers.current.get(event.pointerId)
    if (!before) return
    const point = { x: event.clientX, y: event.clientY }
    if (pointers.current.size === 2) {
      const old = span()
      pointers.current.set(event.pointerId, point)
      const now = span()
      if (old.distance && now.distance) zoomBy(now.distance / old.distance, old.middle, now.middle)
      return
    }
    pointers.current.set(event.pointerId, point)
    if (zoomed) zoomBy(1, before, point)
    else {
      swipe.move(point, event.timeStamp)
      away.move(point, event.timeStamp)
    }
  }
  const handlePointerEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.delete(event.pointerId)) return
    if (!pointers.current.size) setMoving(false)
    const start = single.current
    single.current = null
    if (event.type !== 'pointerup') {
      swipe.cancel()
      away.cancel()
    }
    if (!start || event.type !== 'pointerup') return
    const point = { x: event.clientX, y: event.clientY }
    const wasSwipe = swipe.end(point, event.timeStamp)
    if (away.end(point, event.timeStamp) || wasSwipe) return
    if (Math.hypot(point.x - start.x, point.y - start.y) > TAP_DISTANCE) return
    const last = lastTap.current
    const twice =
      last &&
      event.timeStamp - last.time < DOUBLE_TAP_MS &&
      Math.hypot(point.x - last.x, point.y - last.y) < DOUBLE_TAP_DISTANCE
    lastTap.current = twice ? null : { ...point, time: event.timeStamp }
    if (twice) zoomBy(zoomed ? 0 : TAP_ZOOM, point)
    else if (event.pointerType === 'touch' || (photoOnly && clickToShow)) singleTap.tapped()
  }

  const showControls = (controls ?? !compact) && Boolean(preview || onPhotoOnlyChange)
  const shownWidth = fitWidth * zoom
  const shownHeight = fitHeight * zoom
  const visible = {
    x: shownWidth ? Math.max(0, 0.5 - (x + area.width / 2) / shownWidth) : 0,
    y: shownHeight ? Math.max(0, 0.5 - (y + area.height / 2) / shownHeight) : 0,
    width: shownWidth ? Math.min(1, area.width / shownWidth) : 1,
    height: shownHeight ? Math.min(1, area.height / shownHeight) : 1,
  }
  const sharp = useSharpPart({
    assetId,
    loadPart: onPhone ? fetchPhonePart : undefined,
    previewUrl: preview,
    // However small the photo is on the screen, such a preview is not enough.
    previewWidth: loaded ? (previewComplete ? loaded.width : 1) : 0,
    adjustments,
    visible,
    photoWidth: shownWidth * density,
    photoHeight: shownHeight * density,
    fullWidth: width ?? 0,
    enabled:
      (!onPhone || (previewComplete && !adjustments && canReadPhonePart(assetId, name, preview))) &&
      (!previewComplete || (zoomed && Math.max(width ?? 0, height ?? 0) > PREVIEW_LONG_EDGE)),
  })
  // From the whole photo only: the size of a part is rounded.
  if (look && sharp && sharp.width === 1 && sharp.height === 1 && finished?.look !== look)
    setFinished({ look, ratio: sharp.ratio })
  const transition = (names: string[]) =>
    moving ? 'none' : names.map((name) => `${name} 120ms ease-out`).join(', ')

  return (
    <>
      <div
        ref={areaRef}
        data-testid="photo-area"
        className={`absolute inset-0 touch-none select-none overflow-hidden ${
          workspace ? photoGroundClass(photoOnly) : ''
        } ${zoomed ? (moving ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <div ref={trackRef} className={`absolute inset-0 ${dimmed ? 'opacity-35' : ''}`}>
          <div
            key={assetId}
            className="absolute left-1/2 top-1/2"
            style={{
              width: fitWidth,
              height: fitHeight,
              transform: `translate(-50%, -50%) translate3d(${x}px, ${y}px, 0) scale(${zoom})`,
              // A small preview has all pixels of the photo, and shows them one by one.
              imageRendering:
                zoom === realZoom && loaded?.width === width ? 'pixelated' : undefined,
              transition: transition(['transform']),
            }}
          >
            {placeholder ? (
              <img
                src={placeholder}
                alt=""
                draggable={false}
                className="absolute inset-0 h-full w-full object-contain"
              />
            ) : null}
            {preview ? (
              <img
                ref={preferPreview}
                fetchPriority="high"
                src={preview}
                alt={name}
                draggable={false}
                onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
                  if (!naturalWidth || !naturalHeight) return
                  const size = { width: naturalWidth, height: naturalHeight }
                  setLoaded({ ...size, src: preview })
                  onLoaded?.(size)
                }}
                className="absolute inset-0 h-full w-full object-contain"
              />
            ) : null}
            {overlay?.(zoom)}
          </div>
          {sharp ? (
            // Not inside of the scaled element, where some browsers blur it.
            <img
              src={sharp.url}
              alt=""
              draggable={false}
              data-testid="sharp-part"
              className="pointer-events-none absolute max-w-none"
              style={{
                ...boxOfPart(
                  sharp,
                  {
                    left: (area.width - shownWidth) / 2 + x,
                    top: (area.height - shownHeight) / 2 + y,
                    width: shownWidth,
                    height: shownHeight,
                  },
                  origin
                ),
                transition: transition(['left', 'top', 'width', 'height']),
              }}
            />
          ) : null}
          {swiping ? <SwipeNeighbours previous={previous} next={next} /> : null}
        </div>
        {preview ? null : (
          <p
            role="status"
            className={`badge badge--photo absolute inset-x-0 mx-auto w-fit max-w-full text-center text-body ${showControls ? 'top-1/2 -translate-y-1/2' : 'bottom-4'}`}
          >
            {t('The preview is not ready yet.')}
          </p>
        )}
      </div>
      {showControls ? (
        <ZoomControls
          compact={compact}
          canZoom={Boolean(preview)}
          zoom={zoom}
          minZoom={1}
          maxZoom={maxZoom}
          onZoom={(next) => zoomBy(next / zoom)}
          visible={visible}
          onMove={(px, py) =>
            setView(inside({ zoom, x: (0.5 - px) * shownWidth, y: (0.5 - py) * shownHeight }))
          }
          ratio={ratio}
          photoOnly={photoOnly}
          onPhotoOnlyChange={onPhotoOnlyChange}
        >
          {preview ? (
            <img src={placeholder ?? preview} alt="" draggable={false} className="h-full w-full" />
          ) : null}
        </ZoomControls>
      ) : null}
    </>
  )
}
