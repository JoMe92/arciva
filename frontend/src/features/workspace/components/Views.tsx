import React, { useState, useRef, useEffect, useCallback, useLayoutEffect, useMemo } from 'react'
import {
  Photo,
  GridSelectOptions,
  InspectorViewportRect,
  InspectorPreviewPanCommand,
} from '../types'
import {
  createDefaultQuickFixState,
  QuickFixState,
  quickFixStateToPayload,
} from '../quickFixState'
import { useQuickFixRenderer } from '../worker/useQuickFixRenderer'
import { computeCols, COLOR_MAP } from '../utils'
import type { CropDraft } from '../cropUtils'
import { RawPlaceholder, RawPlaceholderFrame } from '../../../components/RawPlaceholder'
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from './icons'
import { StarIcon, StarRow, ColorSwatch, Badge, BadgeConfig } from './Common'
import { CropFrame } from './CropFrame'
import { PhotoGridLayout } from './PhotoGridLayout'
import { useVisibleRange } from '../../../shared/hooks/useVisibleRange'

export function GridView({
  items,
  size,
  gap = 12,
  containerWidth,
  onOpen,
  onSelect,
  selectedIds,
  compact = false,
  selecting = false,
  dateLabel,
}: {
  items: Photo[]
  size: number
  gap?: number
  containerWidth: number
  onOpen: (idx: number) => void
  onSelect?: (idx: number, options?: GridSelectOptions) => void
  selectedIds?: Set<string>
  /** Touch layout: a tap opens the photo unless `selecting` is on. */
  compact?: boolean
  selecting?: boolean
  /** Only for photos sorted by date. */
  dateLabel?: (photo: Photo) => string
}) {
  if (compact) {
    return (
      <PhotoGridLayout items={items} minTileWidth={108} gap={4} padding={4} dateLabel={dateLabel}>
        {(p, idx, passing) => {
          const selected = selecting && Boolean(selectedIds?.has(p.id))
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => (selecting ? onSelect?.(idx, { ctrlKey: true }) : onOpen(idx))}
              aria-label={`${selecting ? 'Select' : 'Open'} ${p.name || 'photo'}`}
              aria-pressed={selecting ? selected : undefined}
              className={`relative aspect-square overflow-hidden rounded-md bg-[var(--placeholder-bg-beige,#F3EBDD)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--focus-ring,#C78772)] ${p.rejected ? 'opacity-45' : ''}`}
            >
              {passing ? null : p.thumbSrc ? (
                <img
                  {...gridImage(p, '(min-width: 640px) 160px, 33vw')}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              ) : (
                <RawPlaceholder
                  ratio={p.placeholderRatio}
                  title={p.name || 'Placeholder image'}
                  fit="contain"
                />
              )}
              <CompactThumbBadges photo={p} />
              {selecting ? (
                <span
                  aria-hidden="true"
                  className={`absolute right-1.5 top-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border-2 border-white shadow ${selected ? 'bg-[var(--primary,#A56A4A)] text-white' : 'bg-black/25'}`}
                >
                  {selected ? <CheckIcon className="h-4 w-4" /> : null}
                </span>
              ) : null}
            </button>
          )
        }}
      </PhotoGridLayout>
    )
  }
  const cols = computeCols(containerWidth, size, gap)
  const twoLine = cols >= 4
  return (
    <PhotoGridLayout
      items={items}
      minTileWidth={size}
      gap={gap}
      padding={12}
      captionHeight={twoLine ? 92 : 62}
      dateLabel={dateLabel}
    >
      {(p, idx, passing) => (
        <div
          key={p.id}
          className={`group border bg-[var(--surface,#FFFFFF)] flex flex-col transition-shadow ${selectedIds?.has(p.id)
            ? 'border-[var(--charcoal-800,#1F1E1B)] shadow-[0_0_0_1px_var(--charcoal-800,#1F1E1B)]'
            : 'border-[var(--border,#E1D3B9)]'
            }`}
        >
          <div className="relative aspect-square w-full overflow-hidden bg-[var(--placeholder-bg-beige,#F3EBDD)] flex items-center justify-center">
            <button
              className="absolute inset-0 flex items-center justify-center focus:outline-none"
              type="button"
              onClick={(event) =>
                onSelect?.(idx, {
                  shiftKey: event.shiftKey,
                  metaKey: event.metaKey,
                  ctrlKey: event.ctrlKey,
                })
              }
              onDoubleClick={() => onOpen(idx)}
              aria-label={`Open ${p.name || 'photo'}`}
            >
              {passing ? null : p.thumbSrc ? (
                <img
                  {...gridImage(p, `${Math.round(size * 1.25)}px`)}
                  alt={p.name}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain"
                />
              ) : (
                <RawPlaceholder
                  ratio={p.placeholderRatio}
                  title={p.name || 'Placeholder image'}
                  fit="contain"
                />
              )}
            </button>
            <ThumbContent p={p} />
          </div>
          <ThumbOverlay p={p} twoLine={twoLine} />
        </div>
      )}
    </PhotoGridLayout>
  )
}

/** What the grid has loaded per photo. Other views show it without a request. */
const loadedGridImages = new Map<string, string>()
const cachedThumb = (photo: Photo) => loadedGridImages.get(photo.id) ?? photo.thumbSrc ?? undefined

/** Lets the browser choose the sharper file only where the tile needs it. */
function gridImage(photo: Photo, sizes: string) {
  return {
    onLoad: (event: React.SyntheticEvent<HTMLImageElement>) => {
      loadedGridImages.set(photo.id, event.currentTarget.currentSrc)
    },
    src: photo.thumbSrc ?? undefined,
    srcSet: photo.gridSrcSet ?? undefined,
    sizes,
  }
}

function CompactThumbBadges({ photo }: { photo: Photo }) {
  if (!photo.rating && !photo.picked && photo.tag === 'None' && !photo.hasEdits) return null
  return (
    <span className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/60 to-transparent px-1.5 pb-1 pt-4 text-[11px] font-semibold text-white">
      {photo.rating ? (
        <span className="inline-flex items-center gap-0.5">
          <StarIcon filled className="h-3 w-3" />
          {photo.rating}
        </span>
      ) : null}
      {photo.picked ? <CheckIcon className="h-3.5 w-3.5" aria-label="Picked" /> : null}
      {photo.hasEdits ? <span title="Has adjustments">±</span> : null}
      {photo.tag !== 'None' ? (
        <span
          className="ml-auto h-2.5 w-2.5 rounded-full border border-white"
          style={{ backgroundColor: COLOR_MAP[photo.tag] }}
        />
      ) : null}
    </span>
  )
}

/** Paints renderer output directly, without encoding it to an image file first. */
function RenderedImage({ image, alt }: { image: ImageData; alt: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (canvas.width !== image.width) canvas.width = image.width
    if (canvas.height !== image.height) canvas.height = image.height
    canvas.getContext('2d')?.putImageData(image, 0, 0)
  }, [image])
  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={alt}
      className="pointer-events-none h-full w-full select-none object-contain"
    />
  )
}

export function DetailView({
  items,
  index,
  setIndex,
  className = '',
  selectedIds,
  onSelect,
  paginatorRef,
  zoom = 1,
  minZoom = 1,
  maxZoom = 4,
  zoomStep = 1.2,
  onViewportChange,
  viewportResetKey,
  assetDimensions,
  onZoomChange,
  previewPanRequest,
  showFilmstrip = true,
  enableSwipeNavigation = false,
  cropDraft,
  onCropDraftChange,
  quickFixState,
  adjusting = false,
  compact = false,
}: {
  items: Photo[]
  index: number
  setIndex: (n: number) => void
  className?: string
  selectedIds?: Set<string>
  onSelect?: (idx: number, options?: GridSelectOptions) => void
  paginatorRef?: React.Ref<HTMLDivElement>
  zoom?: number
  minZoom?: number
  maxZoom?: number
  zoomStep?: number
  onViewportChange?: (rect: InspectorViewportRect | null) => void
  viewportResetKey?: number
  assetDimensions?: { width: number; height: number } | null
  onZoomChange?: React.Dispatch<React.SetStateAction<number>>
  previewPanRequest?: InspectorPreviewPanCommand | null
  showFilmstrip?: boolean
  enableSwipeNavigation?: boolean
  /** Shows the whole photo with this frame on it. */
  cropDraft?: CropDraft | null
  onCropDraftChange?: (draft: CropDraft) => void
  quickFixState?: QuickFixState | null
  /** A slider is moving, so speed matters more than detail. */
  adjusting?: boolean
  compact?: boolean
}) {
  const cur = items[index]
  const cropModeActive = Boolean(cropDraft)
  const canPrev = index > 0
  const canNext = index < items.length - 1
  const THUMB = compact ? 56 : 88
  const stripPadding = compact ? 4 : 12
  const stripStride = THUMB + stripPadding
  const itemsLength = items.length
  const indexRef = useRef(index)
  const itemsLengthRef = useRef(itemsLength)

  useEffect(() => {
    indexRef.current = index
  }, [index])

  useEffect(() => {
    itemsLengthRef.current = itemsLength
  }, [itemsLength])

  const stripNodeRef = useRef<HTMLDivElement | null>(null)
  const [stripEl, setStripEl] = useState<HTMLDivElement | null>(null)
  const setStripRef = useCallback((node: HTMLDivElement | null) => {
    stripNodeRef.current = node
    setStripEl(node)
  }, [])

  const strip = useVisibleRange(stripEl, {
    count: itemsLength,
    stride: stripStride,
    offset: stripPadding,
    horizontal: true,
  })

  const rootClass = ['grid', 'h-full', 'w-full', 'min-h-0', 'min-w-0', className]
    .filter(Boolean)
    .join(' ')
  const ensureThumbVisible = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = stripNodeRef.current
    const total = itemsLengthRef.current
    if (!container || !total) return
    const targetIndex = indexRef.current
    // The image itself may not exist yet, but its place is known.
    const left = targetIndex * stripStride - container.scrollLeft
    const right = left + THUMB + 2 * stripPadding - container.clientWidth
    const distance = left < 0 ? left : right > 0 ? right : 0
    if (!distance) return
    container.scrollTo({
      left: container.scrollLeft + distance,
      behavior: Math.abs(distance) > 2 * container.clientWidth ? 'auto' : behavior,
    })
  }, [THUMB, stripPadding, stripStride])
  const viewerRef = useRef<HTMLDivElement | null>(null)
  const dragStateRef = useRef<{ pointerId: number | null; lastX: number; lastY: number } | null>(
    null
  )
  const swipeStateRef = useRef<{ pointerId: number; startX: number; startTime: number } | null>(
    null
  )
  const [containerSize, setContainerSize] = useState({ width: 0, height: 0 })
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const clampZoomValue = useCallback(
    (value: number) => {
      if (!Number.isFinite(value)) return minZoom
      return Math.min(maxZoom, Math.max(minZoom, value))
    },
    [minZoom, maxZoom]
  )

  const zoomValue = useMemo(() => {
    return cropModeActive ? 1 : clampZoomValue(zoom)
  }, [zoom, clampZoomValue, cropModeActive])
  const SWIPE_DISTANCE = 40
  const SWIPE_MAX_DURATION = 800

  const handleSwipePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!enableSwipeNavigation || zoomValue > 1 || cropModeActive) return
      swipeStateRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startTime: event.timeStamp,
      }
    },
    [cropModeActive, enableSwipeNavigation, zoomValue]
  )

  const cancelSwipeTracking = useCallback((pointerId?: number) => {
    if (pointerId === undefined) {
      swipeStateRef.current = null
      return
    }
    if (swipeStateRef.current && swipeStateRef.current.pointerId === pointerId) {
      swipeStateRef.current = null
    }
  }, [])

  const triggerSwipeNavigation = useCallback(
    (direction: 'prev' | 'next') => {
      const currentIndex = indexRef.current
      if (direction === 'prev' && currentIndex > 0) {
        setIndex(Math.max(0, currentIndex - 1))
      } else if (direction === 'next' && currentIndex < itemsLengthRef.current - 1) {
        setIndex(Math.min(itemsLengthRef.current - 1, currentIndex + 1))
      }
    },
    [setIndex]
  )

  const handleSwipePointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!enableSwipeNavigation || zoomValue > 1 || cropModeActive) return
      const state = swipeStateRef.current
      if (!state || state.pointerId !== event.pointerId) return
      const deltaX = event.clientX - state.startX
      const deltaTime = event.timeStamp - state.startTime
      if (Math.abs(deltaX) >= SWIPE_DISTANCE && deltaTime <= SWIPE_MAX_DURATION) {
        if (deltaX < 0) triggerSwipeNavigation('next')
        else triggerSwipeNavigation('prev')
      }
      swipeStateRef.current = null
    },
    [cropModeActive, enableSwipeNavigation, triggerSwipeNavigation, zoomValue]
  )
  const handleSwipePointerCancel = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      cancelSwipeTracking(event.pointerId)
    },
    [cancelSwipeTracking]
  )

  useEffect(() => {
    const node = viewerRef.current
    if (!node) return
    if (typeof ResizeObserver === 'undefined') {
      const rect = node.getBoundingClientRect()
      setContainerSize({ width: rect.width, height: rect.height })
      return
    }
    const observer = new ResizeObserver((entries) => {
      if (!entries.length) return
      const entry = entries[0]
      setContainerSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [cur ? cur.id : null])

  const fallbackRatio = useMemo(() => {
    if (!cur?.placeholderRatio) return 1
    const parts = String(cur.placeholderRatio)
      .split('x')
      .map((part) => Number(part))
    if (
      parts.length === 2 &&
      Number.isFinite(parts[0]) &&
      Number.isFinite(parts[1]) &&
      parts[1] !== 0
    ) {
      return Math.abs(parts[0] / parts[1])
    }
    return 1
  }, [cur?.placeholderRatio])

  // The decoded image knows its real ratio; the placeholder ratio is only a guess.
  const [loadedRatio, setLoadedRatio] = useState<{ id: string; ratio: number } | null>(null)

  const cropPhotoRatio = cropDraft?.photoRatio
  const detailAspectRatio = useMemo(() => {
    if (cropPhotoRatio) return cropPhotoRatio
    if (loadedRatio && loadedRatio.id === cur?.id) return loadedRatio.ratio
    const width = assetDimensions?.width
    const height = assetDimensions?.height
    if (Number.isFinite(width) && Number.isFinite(height) && width && height) {
      const ratio = width / height
      if (ratio > 0) return ratio
    }
    return fallbackRatio || 1
  }, [
    assetDimensions?.width,
    assetDimensions?.height,
    cropPhotoRatio,
    cur?.id,
    fallbackRatio,
    loadedRatio,
  ])
  const baseSize = useMemo(() => {
    if (!containerSize.width || !containerSize.height) return { width: 0, height: 0 }
    const ratio = detailAspectRatio || 1
    const containerRatio = containerSize.width / containerSize.height || 1
    if (ratio >= containerRatio) {
      const width = containerSize.width
      const height = ratio ? width / ratio : containerSize.height
      return { width, height }
    }
    const height = containerSize.height
    const width = height * ratio
    return { width, height }
  }, [containerSize.width, containerSize.height, detailAspectRatio])
  const scaledWidth = baseSize.width * zoomValue
  const scaledHeight = baseSize.height * zoomValue
  const maxOffsetX = Math.max(0, (scaledWidth - containerSize.width) / 2)
  const maxOffsetY = Math.max(0, (scaledHeight - containerSize.height) / 2)

  const clampPanValue = useCallback(
    (value: number, axis: 'x' | 'y') => {
      const limit = axis === 'x' ? maxOffsetX : maxOffsetY
      if (!Number.isFinite(value) || limit <= 0) return 0
      return Math.min(limit, Math.max(-limit, value))
    },
    [maxOffsetX, maxOffsetY]
  )

  const clampPanState = useCallback(
    (next: { x: number; y: number }) => ({
      x: clampPanValue(next.x, 'x'),
      y: clampPanValue(next.y, 'y'),
    }),
    [clampPanValue]
  )

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPan((prev) => clampPanState(prev))
  }, [clampPanState])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPan({ x: 0, y: 0 })
    dragStateRef.current = null
    setIsDragging(false)
  }, [cur?.id, viewportResetKey])

  useEffect(() => {
    if (!previewPanRequest) return
    if (!containerSize.width || !containerSize.height || !scaledWidth || !scaledHeight) return
    const viewWidth = Math.min(containerSize.width, scaledWidth)
    const viewHeight = Math.min(containerSize.height, scaledHeight)
    const normalizedWidth = Math.min(1, scaledWidth ? viewWidth / scaledWidth : 1)
    const normalizedHeight = Math.min(1, scaledHeight ? viewHeight / scaledHeight : 1)
    const clampCoord = (value: number, size: number) => {
      const max = Math.max(0, 1 - size)
      if (!Number.isFinite(value)) return 0
      return Math.min(max, Math.max(0, value))
    }
    const targetX = clampCoord(previewPanRequest.x, normalizedWidth)
    const targetY = clampCoord(previewPanRequest.y, normalizedHeight)

    const computePanFromNormalized = (target: number, axis: 'x' | 'y') => {
      const scaled = axis === 'x' ? scaledWidth : scaledHeight
      const container = axis === 'x' ? containerSize.width : containerSize.height
      if (!scaled || !container) return 0
      if (scaled <= container) return 0
      const desiredImageOffset = -target * scaled
      const centeredOffset = (container - scaled) / 2
      return clampPanValue(desiredImageOffset - centeredOffset, axis)
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPan({
      x: computePanFromNormalized(targetX, 'x'),
      y: computePanFromNormalized(targetY, 'y'),
    })
  }, [
    // clampPanValue, // Removed to avoid loop
    containerSize.height,
    containerSize.width,
    previewPanRequest,
    scaledHeight,
    scaledWidth,
  ])

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (cropModeActive || zoomValue <= 1) return
      event.preventDefault()
      event.currentTarget.setPointerCapture(event.pointerId)
      dragStateRef.current = {
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
      }
      setIsDragging(true)
    },
    [cropModeActive, zoomValue]
  )

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (cropModeActive) return
      const state = dragStateRef.current
      if (!state || state.pointerId !== event.pointerId) return
      event.preventDefault()
      const dx = event.clientX - state.lastX
      const dy = event.clientY - state.lastY
      state.lastX = event.clientX
      state.lastY = event.clientY
      setPan((prev) => clampPanState({ x: prev.x + dx, y: prev.y + dy }))
    },
    [clampPanState, cropModeActive]
  )

  const endPointerInteraction = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current
    if (!state || state.pointerId !== event.pointerId) return
    dragStateRef.current = null
    setIsDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }, [])

  // Pinch to zoom and double tap, for touch only.
  const pinchPointersRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null)
  const lastTapRef = useRef(0)
  const pinchDistance = () => {
    const [a, b] = Array.from(pinchPointersRef.current.values())
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  const handleTouchDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'touch' || !onZoomChange || cropModeActive) return
    pinchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pinchPointersRef.current.size === 2) {
      pinchRef.current = { distance: pinchDistance(), zoom: zoomValue }
      cancelSwipeTracking()
      dragStateRef.current = null
    }
  }
  const handleTouchMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pinchPointersRef.current.has(event.pointerId)) return
    pinchPointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const pinch = pinchRef.current
    if (!pinch || !pinch.distance || !onZoomChange) return
    onZoomChange(clampZoomValue((pinch.zoom * pinchDistance()) / pinch.distance))
  }
  const handleTouchEnd = (event: React.PointerEvent<HTMLDivElement>, released: boolean) => {
    const start = pinchPointersRef.current.get(event.pointerId)
    if (!start) return
    pinchPointersRef.current.delete(event.pointerId)
    if (pinchRef.current) {
      if (!pinchPointersRef.current.size) pinchRef.current = null
      return
    }
    const swipe = swipeStateRef.current
    const moved = swipe ? Math.abs(event.clientX - swipe.startX) > 10 : isDragging && zoomValue <= 1
    if (!released || moved || !onZoomChange) return
    if (event.timeStamp - lastTapRef.current < 300) {
      lastTapRef.current = 0
      onZoomChange(zoomValue > minZoom ? minZoom : Math.min(maxZoom, 2.5))
    } else {
      lastTapRef.current = event.timeStamp
    }
  }

  const interactionCursor =
    cropModeActive || zoomValue <= 1 ? 'default' : isDragging ? 'grabbing' : 'grab'
  const handleWheelZoom = useCallback(
    (event: React.WheelEvent<HTMLDivElement>) => {
      if (!onZoomChange || !cur || cropModeActive) return
      event.preventDefault()
      const direction = event.deltaY < 0 ? zoomStep : 1 / zoomStep
      const nextZoom = clampZoomValue(zoomValue * direction)
      if (nextZoom === zoomValue) return
      onZoomChange(() => nextZoom)
    },
    [clampZoomValue, cropModeActive, cur, onZoomChange, zoomStep, zoomValue]
  )

  // Calculate worker asset for DetailView
  const workerAsset = useMemo(() => {
    if (!cur) return null
    return {
      id: cur.id,
      preview_url: cur.previewSrc,
      thumb_url: cur.thumbSrc,
    }
  }, [cur])

  // Use the renderer hook
  // Convert state to payload format expected by the worker
  const quickFixPayload = useMemo(() => {
    if (!quickFixState) return null
    // While cropping, the frame shows on the whole photo.
    const crop = cropModeActive ? createDefaultQuickFixState().crop : quickFixState.crop
    return quickFixStateToPayload({ ...quickFixState, crop })
  }, [cropModeActive, quickFixState])

  const { rendered: newest } = useQuickFixRenderer(
    workerAsset,
    cur ? quickFixPayload : null,
    adjusting
  )
  const rendered = cropModeActive && newest?.cropped ? null : newest

  const detailImage = useMemo(() => {
    if (!cur) return null

    if (rendered) return <RenderedImage image={rendered.image} alt={cur.name} />

    const displaySrc = cur.previewSrc || cur.thumbSrc
    if (displaySrc) {
      return (
        <img
          // A new element per photo, so the old one never lingers while loading.
          key={cur.id}
          src={displaySrc}
          alt={cur.name}
          draggable={false}
          decoding="async"
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget
            if (naturalWidth && naturalHeight) {
              setLoadedRatio({ id: cur.id, ratio: naturalWidth / naturalHeight })
            }
          }}
          // The image of the grid is already cached and holds the place meanwhile.
          style={{ backgroundImage: cur.thumbSrc ? `url("${cachedThumb(cur)}")` : undefined }}
          className="pointer-events-none h-full w-full select-none bg-contain bg-center bg-no-repeat object-contain"
        />
      )
    }

    return (
      <div className="pointer-events-none">
        <RawPlaceholder
          ratio={cur.placeholderRatio}
          title={cur.name || 'Placeholder image'}
          fit="contain"
        />
      </div>
    )
  }, [cur, rendered])

  // Neighbours are loaded ahead, so moving to the next photo is instant. The photo
  // itself comes first.
  const currentLoaded = Boolean(cur) && loadedRatio?.id === cur?.id
  const nextSrc = items[index + 1]?.previewSrc
  const previousSrc = items[index - 1]?.previewSrc
  useEffect(() => {
    if (!currentLoaded) return
    for (const src of [nextSrc, previousSrc]) {
      if (src) new Image().src = src
    }
  }, [currentLoaded, nextSrc, previousSrc])

  useEffect(() => {
    if (!rendered) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadedRatio((prev) => {
      const ratio = rendered.image.width / rendered.image.height
      // Rounded sizes of a draft must not make the photo jump.
      if (prev?.id === rendered.assetId && Math.abs(prev.ratio / ratio - 1) < 0.004) return prev
      return { id: rendered.assetId, ratio }
    })
  }, [rendered])
  useEffect(() => {
    if (!onViewportChange) return
    if (!cur) {
      onViewportChange(null)
      return
    }
    if (!containerSize.width || !containerSize.height || !scaledWidth || !scaledHeight) {
      onViewportChange({ x: 0, y: 0, width: 1, height: 1 })
      return
    }
    const containerWidth = containerSize.width
    const containerHeight = containerSize.height
    const viewWidth = Math.min(containerWidth, scaledWidth)
    const viewHeight = Math.min(containerHeight, scaledHeight)
    const normalizedWidth = Math.min(1, scaledWidth ? viewWidth / scaledWidth : 1)
    const normalizedHeight = Math.min(1, scaledHeight ? viewHeight / scaledHeight : 1)
    const imageLeft = (containerWidth - scaledWidth) / 2 + pan.x
    const imageTop = (containerHeight - scaledHeight) / 2 + pan.y
    const visibleLeft = Math.max(0, -imageLeft)
    const visibleTop = Math.max(0, -imageTop)
    const rawX = scaledWidth ? visibleLeft / scaledWidth : 0
    const rawY = scaledHeight ? visibleTop / scaledHeight : 0
    const clampCoord = (value: number, size: number) => {
      const max = Math.max(0, 1 - size)
      if (!Number.isFinite(value)) return 0
      return Math.min(max, Math.max(0, value))
    }
    onViewportChange({
      x: clampCoord(rawX, normalizedWidth),
      y: clampCoord(rawY, normalizedHeight),
      width: normalizedWidth,
      height: normalizedHeight,
    })
  }, [
    containerSize.height,
    containerSize.width,
    cur,
    onViewportChange,
    pan.x,
    pan.y,
    scaledHeight,
    scaledWidth,
  ])

  useEffect(() => {
    ensureThumbVisible('smooth')
  }, [index, ensureThumbVisible])

  const prevItemsLengthRef = useRef(itemsLength)
  useEffect(() => {
    if (prevItemsLengthRef.current !== itemsLength) {
      prevItemsLengthRef.current = itemsLength
      ensureThumbVisible('auto')
    }
  }, [itemsLength, ensureThumbVisible])

  useEffect(() => {
    const node = stripEl
    if (!node) return
    ensureThumbVisible('auto')
    if (typeof ResizeObserver === 'undefined') {
      const handleResize = () => ensureThumbVisible('auto')
      window.addEventListener('resize', handleResize)
      return () => window.removeEventListener('resize', handleResize)
    }
    const observer = new ResizeObserver(() => ensureThumbVisible('auto'))
    observer.observe(node)
    return () => observer.disconnect()
  }, [stripEl, ensureThumbVisible])

  const gridTemplateRows = showFilmstrip ? 'minmax(0,1fr) auto' : 'minmax(0,1fr)'

  return (
    <div className={rootClass} style={{ gridTemplateRows }}>
      <div className="relative min-h-0 min-w-0 overflow-hidden">
        {cur ? (
          <>
            <div
              className={`absolute inset-0 bg-[var(--placeholder-bg-beige,#F3EBDD)] ${cropModeActive ? 'p-6' : compact ? '' : 'p-4'}`}
            >
              <div
                ref={viewerRef}
                // The handles may reach over the edge of the photo.
                className={`relative h-full w-full ${cropModeActive ? '' : 'overflow-hidden'}`}
              >
                <div
                  className="absolute inset-0"
                  style={{
                    cursor: interactionCursor,
                    touchAction:
                      compact || cropModeActive || zoomValue > 1 || enableSwipeNavigation
                        ? 'none' : 'auto',
                  }}
                  onPointerDown={(event) => {
                    handleTouchDown(event)
                    if (pinchRef.current) return
                    handlePointerDown(event)
                    handleSwipePointerDown(event)
                  }}
                  onPointerMove={(event) => {
                    handleTouchMove(event)
                    if (!pinchRef.current) handlePointerMove(event)
                  }}
                  onPointerUp={(event) => {
                    handleTouchEnd(event, true)
                    endPointerInteraction(event)
                    handleSwipePointerUp(event)
                  }}
                  onPointerLeave={(event) => {
                    handleTouchEnd(event, false)
                    endPointerInteraction(event)
                    handleSwipePointerCancel(event)
                  }}
                  onPointerCancel={(event) => {
                    handleTouchEnd(event, false)
                    endPointerInteraction(event)
                    handleSwipePointerCancel(event)
                  }}
                  onWheel={handleWheelZoom}
                >
                  <div
                    className="absolute left-1/2 top-1/2"
                    style={{
                      width: baseSize.width || undefined,
                      height: baseSize.height || undefined,
                      transform: `translate(-50%, -50%) translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoomValue})`,
                      transition: isDragging ? 'none' : 'transform 120ms ease-out',
                    }}
                  >
                    <div className="relative h-full w-full">
                      <div className="pointer-events-none absolute inset-0 overflow-hidden">
                        <div
                          className="h-full w-full"
                          style={
                            cropDraft ? { transform: `rotate(${cropDraft.angle}deg)` } : undefined
                          }
                        >
                          {detailImage}
                        </div>
                      </div>
                      {cropDraft && onCropDraftChange && baseSize.width && baseSize.height ? (
                        <CropFrame
                          width={baseSize.width}
                          height={baseSize.height}
                          draft={cropDraft}
                          onChange={(frame) => onCropDraftChange({ ...cropDraft, frame })}
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </>
        ) : (
          <div className="absolute inset-0 grid place-items-center">
            <RawPlaceholderFrame
              ratio="16x9"
              className="w-[380px] h-[240px] rounded-xl border border-[var(--border,#E1D3B9)]"
              title="Placeholder image"
            />
          </div>
        )}
      </div>

      {showFilmstrip ? (
        <div className="group relative w-full min-w-0 border-t border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]">
          {items.length > 0 ? (
            <div
              ref={paginatorRef}
              tabIndex={-1}
              role="group"
              aria-label="Image paginator"
              className="pointer-events-none absolute inset-y-0 left-0 right-0 z-10 flex items-center justify-between px-4 opacity-0 transition-opacity duration-150 focus:opacity-100 focus-visible:opacity-100 focus-within:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100"
            >
              <button
                type="button"
                aria-label="Previous image"
                onClick={() => canPrev && setIndex(Math.max(0, index - 1))}
                disabled={!canPrev}
                className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-[0_10px_30px_rgba(31,30,27,0.18)] transition hover:bg-[var(--surface-hover,#F4EBDD)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,#1A73E8)] disabled:cursor-default disabled:opacity-40 disabled:shadow-none"
              >
                <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next image"
                onClick={() => canNext && setIndex(Math.min(items.length - 1, index + 1))}
                disabled={!canNext}
                className="pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-[var(--text,#1F1E1B)] shadow-[0_10px_30px_rgba(31,30,27,0.18)] transition hover:bg-[var(--surface-hover,#F4EBDD)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring,#1A73E8)] disabled:cursor-default disabled:opacity-40 disabled:shadow-none"
              >
                <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          <div
            ref={setStripRef}
            className={compact ? 'no-scrollbar overflow-x-auto p-1' : 'thumb-strip min-w-0'}
          >
            {items.length === 0 ? (
              <div className="h-full grid place-items-center">
                <RawPlaceholderFrame
                  ratio="3x2"
                  className="w-[220px] h-[132px] rounded-lg border border-[var(--border,#E1D3B9)]"
                  title="Placeholder image"
                />
              </div>
            ) : (
              <div
                className={`flex items-end ${compact ? 'gap-1' : 'gap-3'}`}
                style={{
                  width: itemsLength * stripStride + (compact ? 0 : 12),
                  paddingLeft: strip.start * stripStride,
                }}
              >
                {items.slice(strip.start, strip.end).map((p, offset) => {
                  const i = strip.start + offset
                  return (
                  <div
                    key={p.id}
                    className="flex shrink-0 flex-col items-stretch text-[11px] leading-tight"
                    style={{ width: THUMB }}
                  >
                    <button
                      data-thumb-index={i}
                      onClick={(event) => {
                        if (onSelect) {
                          onSelect(i, {
                            shiftKey: event.shiftKey,
                            metaKey: event.metaKey,
                            ctrlKey: event.ctrlKey,
                          })
                        } else {
                          setIndex(i)
                        }
                      }}
                      className={`relative overflow-hidden rounded border focus:outline-none focus:ring-2 focus:ring-[var(--sand-200,#EDE1C6)] ${selectedIds?.has(p.id)
                        ? 'border-[var(--charcoal-800,#1F1E1B)] shadow-[0_0_0_1px_var(--charcoal-800,#1F1E1B)]'
                        : i === index
                          ? 'border-[var(--text,#1F1E1B)]'
                          : 'border-[var(--border,#E1D3B9)]'
                        }`}
                      style={{ width: THUMB, height: THUMB }}
                      aria-label={`View ${p.name}`}
                    >
                      <div className="absolute inset-0 flex items-center justify-center bg-[var(--placeholder-bg-beige,#F3EBDD)]">
                        {p.thumbSrc ? (
                          <img
                            src={cachedThumb(p)}
                            alt={p.name}
                            loading="lazy"
                            decoding="async"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <RawPlaceholder
                            ratio={p.placeholderRatio}
                            title={p.name || 'Placeholder image'}
                            fit="contain"
                          />
                        )}
                      </div>
                    </button>
                    {compact ? null : (
                      <div className="mt-1 flex h-4 items-center justify-center gap-1 text-[var(--text-muted,#6B645B)]">
                        {p.rating ? (
                          <span className="inline-flex items-center gap-0.5 text-[var(--primary,#A56A4A)]">
                            <StarIcon filled className="h-3 w-3" />
                            {p.rating}
                          </span>
                        ) : null}
                        {p.tag !== 'None' ? (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: COLOR_MAP[p.tag] }}
                            title={p.tag}
                          />
                        ) : null}
                        {p.picked ? <span className="text-[var(--success,#34B37A)]">Pick</span> : null}
                        {p.rejected ? (
                          <span className="text-[var(--danger,#C73A37)]">Reject</span>
                        ) : null}
                      </div>
                    )}
                  </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function ThumbContent({ p }: { p: Photo }) {
  return (
    <div className="pointer-events-none absolute top-1 left-1 flex items-center gap-1 text-[10px]">
      <span className="px-1 py-0.5 rounded border border-[var(--border,#E1D3B9)] bg-[var(--surface-frosted,#F8F0E4)]">
        {p.displayType ?? p.type}
      </span>
      <span
        className="w-2.5 h-2.5 rounded-full border border-[var(--border,#E1D3B9)]"
        style={{ backgroundColor: COLOR_MAP[p.tag] }}
        aria-hidden
      />
      {p.hasEdits ? (
        <span
          className="px-1 py-0.5 rounded border border-[var(--border,#E1D3B9)] bg-[var(--surface-frosted,#F8F0E4)]"
          title="Has adjustments"
        >
          ±
        </span>
      ) : null}
    </div>
  )
}

export function ThumbOverlay({ p, twoLine }: { p: Photo; twoLine?: boolean }) {
  // Handled by window listeners in ProjectWorkspace.
  const emit = (name: 'rate' | 'pick' | 'reject' | 'color', detail: any) => {
    const ev = new CustomEvent(name, { detail })
    window.dispatchEvent(ev)
  }
  const pickBadge: BadgeConfig = p.picked
    ? { label: 'Picked', tone: 'success', icon: <CheckIcon className="h-3 w-3" />, ariaLabel: 'Picked asset' }
    : p.rejected
      ? { label: 'Rejected', tone: 'danger', icon: '×', ariaLabel: 'Rejected asset' }
      : { label: 'Pending', tone: 'muted', icon: null, ariaLabel: 'Pick or reject pending' }

  const statusBadge: BadgeConfig | null = (() => {
    switch (p.status) {
      case 'READY':
        return null
      case 'PROCESSING':
      case 'QUEUED':
      case 'UPLOADING':
        return { label: 'Processing', tone: 'warning', icon: null, ariaLabel: 'Asset processing' }
      case 'ERROR':
        return { label: 'Error', tone: 'danger', icon: '!', ariaLabel: 'Processing error' }
      case 'MISSING_SOURCE':
        return { label: 'Missing', tone: 'danger', icon: '!', ariaLabel: 'Missing source' }
      case 'DUPLICATE':
        return { label: 'Duplicate', tone: 'muted', icon: null, ariaLabel: 'Duplicate asset' }
      default:
        return {
          label: 'Processing',
          tone: 'warning',
          icon: null,
          ariaLabel: `Status: ${p.status}`,
        }
    }
  })()

  return (
    <div className="border-t border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-2 py-1 text-[11px]">
      {/* The grid relies on all captions having the same height. */}
      <div className="flex h-5 items-center justify-between gap-3">
        <span className="min-w-0 text-[12px] font-semibold text-[var(--text,#1F1E1B)] truncate">
          {p.name}
        </span>
        <div className="flex flex-none items-center whitespace-nowrap">
          <Badge {...(statusBadge ?? pickBadge)} />
        </div>
      </div>
      {twoLine ? (
        <div className="mt-2 flex flex-col gap-1">
          <div className="flex items-center justify-end gap-2">
            <StarRow value={p.rating} onChange={(r) => emit('rate', { id: p.id, r })} />
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              className={`inline-flex h-6 w-6 items-center justify-center rounded border ${p.picked ? 'border-[var(--text,#1F1E1B)]' : 'border-[var(--border,#E1D3B9)]'}`}
              onClick={() => emit('pick', { id: p.id })}
              title="Pick (P)"
            >
              P
            </button>
            <button
              className={`inline-flex h-6 w-6 items-center justify-center rounded border ${p.rejected ? 'border-[var(--text,#1F1E1B)]' : 'border-[var(--border,#E1D3B9)]'}`}
              onClick={() => emit('reject', { id: p.id })}
              title="Reject (X)"
            >
              X
            </button>
            <ColorSwatch value={p.tag} onPick={(t) => emit('color', { id: p.id, t })} />
          </div>
        </div>
      ) : (
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StarRow value={p.rating} onChange={(r) => emit('rate', { id: p.id, r })} />
            <ColorSwatch value={p.tag} onPick={(t) => emit('color', { id: p.id, t })} />
          </div>
          <div className="flex items-center gap-2">
            <button
              className={`inline-flex h-6 w-6 items-center justify-center rounded border ${p.picked ? 'border-[var(--text,#1F1E1B)]' : 'border-[var(--border,#E1D3B9)]'}`}
              onClick={() => emit('pick', { id: p.id })}
              title="Pick (P)"
            >
              P
            </button>
            <button
              className={`inline-flex h-6 w-6 items-center justify-center rounded border ${p.rejected ? 'border-[var(--text,#1F1E1B)]' : 'border-[var(--border,#E1D3B9)]'}`}
              onClick={() => emit('reject', { id: p.id })}
              title="Reject (X)"
            >
              X
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
