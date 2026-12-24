import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import SegmentedChoice from '../../../components/SegmentedChoice'
import ModalShell from '../../../components/modals/ModalShell'
import { send } from '../../../shared/api/send'
import { triggerBrowserDownload } from '../../../shared/downloads'
import { canShare, prefersSharing } from '../../../shared/share'
import { renderedPayload, type QuickFixState } from '../quickFixState'
import {
  calculateCanvasDimensions,
  collagePlaces,
  collageSize,
  cutOff,
  drawPhotos,
  filledCanvasDimensions,
  framedPlace,
  MAX_COLLAGE,
  SOCIAL_TEMPLATES,
} from '../socialCanvas'
import { ChevronLeftIcon, ChevronRightIcon } from '../components/icons'
import type { Photo } from '../types'
import { developedPreview } from '../utils'
import { renderPhoto } from '../worker/client'

const BACKGROUNDS = [
  { color: '#ffffff', name: 'White' },
  { color: '#f3ebdd', name: 'Sand' },
  { color: '#1f1e1b', name: 'Charcoal' },
  { color: '#000000', name: 'Black' },
]

async function loadPhoto(
  photo: Photo,
  adjustments: QuickFixState | null,
  signal: AbortSignal
): Promise<ImageBitmap> {
  // The preview has up to 2048 px, enough for the formats.
  const url = developedPreview(photo, adjustments) || photo.thumbSrc || ''
  const payload = adjustments && renderedPayload(adjustments)
  if (payload)
    return createImageBitmap(await renderPhoto({ url, assetId: photo.id }, payload, signal))
  const response = await send(url, { credentials: 'include', signal })
  if (!response.ok) throw new Error(`Failed to fetch image (${response.status})`)
  return createImageBitmap(await response.blob())
}

type Props = {
  onClose: () => void
  /** One photo, or several for a series or a collage. */
  photos: Photo[]
  /** The saved adjustments by photo. */
  adjustments: Record<string, QuickFixState>
}

const nameOf = (photo: Photo) => (photo.name ?? 'photo').replace(/\.[^.]+$/, '')

const toFile = async (canvas: HTMLCanvasElement, name: string) => {
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.95)
  )
  if (!blob) throw new Error('The canvas could not be saved')
  return new File([blob], `${name}.jpg`, { type: blob.type })
}

/** Puts photos on a background, in the formats of social media. */
export function SocialMediaExportModal({ onClose, ...props }: Props) {
  // Changes behind the window must not start the images afresh.
  const [{ photos, adjustments }] = useState(props)
  const several = photos.length > 1
  const [collage, setCollage] = useState(false)
  const [current, setCurrent] = useState(0)
  const [template, setTemplate] = useState(SOCIAL_TEMPLATES[0])
  const [background, setBackground] = useState(BACKGROUNDS[0].color)
  const [border, setBorder] = useState(0)
  /** Whether the edges are cut off, apart from a collage, which has its own choice. */
  const [whole, setWhole] = useState(true)
  /** The part of each photo that is kept if it fills the format. */
  const [sections, setSections] = useState<Record<string, number>>({})
  const [fill, setFill] = useState(false)
  const [loaded, setLoaded] = useState<{ photos: Photo[]; bitmaps: ImageBitmap[] } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  /** How many images of the series are finished, while they are made. */
  const [made, setMade] = useState<number | null>(null)
  const [finished, setFinished] = useState<{ settings: string; files: File[] } | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const sharing = prefersSharing()
  const busy = made !== null
  const settings = `${template.id} ${background} ${border} ${whole || JSON.stringify(sections)}`
  // Files with other settings have to be made again.
  const series = !collage && finished?.settings === settings ? finished.files : null
  const shown = useMemo(
    () => (collage ? photos : photos.slice(current, current + 1)),
    [collage, current, photos]
  )
  const ready = loaded?.photos === shown

  useEffect(() => () => abortRef.current?.abort(), [])

  useEffect(() => {
    const controller = new AbortController()
    const bitmaps: ImageBitmap[] = []
    const load = async () => {
      // One after another: each photo needs much memory while it is rendered.
      for (const photo of shown) {
        bitmaps.push(await loadPhoto(photo, adjustments[photo.id] ?? null, controller.signal))
        if (controller.signal.aborted) return
      }
      setLoaded({ photos: shown, bitmaps })
    }
    load().catch((error) => {
      if (controller.signal.aborted) return
      console.error('Failed to load the photos for the social media image', error)
      setProblem('Could not load the photo. Close this window and try again.')
    })
    return () => {
      controller.abort()
      bitmaps.forEach((bitmap) => bitmap.close())
    }
  }, [shown, adjustments])

  const drawOne = useCallback(
    (canvas: HTMLCanvasElement, source: ImageBitmap, id: string) => {
      const sizeOf = whole ? calculateCanvasDimensions : filledCanvasDimensions
      const size = sizeOf(source, template.ratio, border)
      const place = framedPlace(size, border)
      drawPhotos(canvas, size, background, [{ source, place, section: sections[id] }], !whole)
    },
    [template, background, border, whole, sections]
  )

  useEffect(() => {
    if (!canvasRef.current || !loaded || loaded.photos !== shown) return
    if (!collage) {
      drawOne(canvasRef.current, loaded.bitmaps[0], shown[0].id)
      return
    }
    const size = collageSize(template.ratio)
    const ratios = loaded.bitmaps.map(({ width, height }) => width / height)
    const places = collagePlaces(ratios, size, border)
    const drawn = loaded.bitmaps.map((source, index) => ({ source, place: places[index] }))
    drawPhotos(canvasRef.current, size, background, drawn, fill)
  }, [loaded, shown, collage, template, background, border, fill, drawOne])

  const photo = !collage && loaded && ready ? loaded.bitmaps[0] : null
  const size = photo
    ? (whole ? calculateCanvasDimensions : filledCanvasDimensions)(photo, template.ratio, border)
    : collage && ready
      ? collageSize(template.ratio)
      : null
  const cut = photo && size && !whole ? cutOff(photo, framedPlace(size, border)) : null
  const movable = cut !== null && Math.max(cut.x, cut.y) > 0.005
  const section = sections[shown[0].id] ?? 0.5
  const keep = (next: number) =>
    setSections((earlier) => ({ ...earlier, [shown[0].id]: Math.min(1, Math.max(0, next)) }))
  const drag = useRef<{ at: number; from: number } | null>(null)
  const pointOf = (event: React.PointerEvent) => (cut?.x ? event.clientX : event.clientY)
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current || !cut) return
    const box = event.currentTarget.getBoundingClientRect()
    const share = Math.max(cut.x, cut.y)
    // The photo follows the finger: what is cut off is as long as this on the screen.
    const hidden = ((cut.x ? box.width : box.height) * share) / (1 - share)
    keep(drag.current.from - (pointOf(event) - drag.current.at) / hidden)
  }

  const deliver = async (files: File[]) => {
    if (sharing && canShare(files)) {
      try {
        await navigator.share({ files })
        return
      } catch (error) {
        // Closing the share sheet is not a failure.
        if ((error as Error)?.name === 'AbortError') return
      }
    }
    for (const file of files) {
      const url = URL.createObjectURL(file)
      triggerBrowserDownload(url, file.name)
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
    }
  }

  const makeSeries = async () => {
    const controller = new AbortController()
    abortRef.current = controller
    const files: File[] = []
    const canvas = document.createElement('canvas')
    const digits = String(photos.length).length
    setMade(0)
    try {
      for (const [index, photo] of photos.entries()) {
        const bitmap = await loadPhoto(photo, adjustments[photo.id] ?? null, controller.signal)
        drawOne(canvas, bitmap, photo.id)
        bitmap.close()
        const number = String(index + 1).padStart(digits, '0')
        files.push(
          await toFile(canvas, `${number}-${nameOf(photo)}-${template.label.toLowerCase()}`)
        )
        if (controller.signal.aborted) return
        setMade(files.length)
      }
    } finally {
      setMade(null)
    }
    // The share sheet only opens right after a tap, which was too long ago.
    if (sharing && canShare(files)) setFinished({ settings, files })
    else await deliver(files)
  }

  const save = async () => {
    setProblem(null)
    try {
      if (series) await deliver(series)
      else if (several && !collage) await makeSeries()
      else {
        const name = `${nameOf(photos[0])}-${collage ? 'collage-' : ''}${template.label.toLowerCase()}`
        await deliver([await toFile(canvasRef.current!, name)])
      }
    } catch (error) {
      if (abortRef.current?.signal.aborted) return
      console.error('Failed to create the social media image', error)
      setProblem('Could not create the image.')
    }
  }

  const saveLabel = sharing ? 'Share or save' : 'Download'
  const primaryLabel = busy
    ? `${made} of ${photos.length}…`
    : several && !collage && !series
      ? sharing
        ? `Create ${photos.length} images`
        : `Download ${photos.length} images`
      : saveLabel

  return createPortal(
    <ModalShell
      title="Social media image"
      onClose={onClose}
      onPrimary={() => void save()}
      primaryLabel={primaryLabel}
      primaryDisabled={!ready || busy}
    >
      <div className="flex flex-col gap-3 short:flex-row sm:flex-row sm:gap-4">
        <div
          className={`relative flex min-w-0 flex-none items-center justify-center rounded-2xl bg-[var(--surface-subtle,#FBF7EF)] p-2 short:sticky short:top-0 short:h-[44dvh] short:flex-1 short:self-start sm:h-[50dvh] sm:flex-1 ${several ? 'h-[22dvh]' : 'h-[30dvh]'}`}
        >
          {problem ? (
            <p role="alert" className="text-center text-[13px]">
              {problem}
            </p>
          ) : null}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={`${collage ? `Collage of ${photos.length} photos` : (shown[0].name ?? 'Photo')} as ${template.label}, ${template.description}`}
            onPointerDown={(event) => {
              if (!movable || busy) return
              event.currentTarget.setPointerCapture(event.pointerId)
              drag.current = { at: pointOf(event), from: section }
            }}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            className={`max-h-full max-w-full border border-[var(--border,#E1D3B9)] ${movable ? 'cursor-grab touch-none active:cursor-grabbing' : ''} ${ready && !problem ? '' : 'hidden'}`}
          />
          {size && !problem ? (
            <span className="badge badge--photo pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 tabular-nums">
              {size.width} × {size.height} px
            </span>
          ) : null}
          {several && !collage ? (
            <div className="absolute inset-x-2 flex justify-between">
              {[-1, 1].map((step) => (
                <button
                  key={step}
                  type="button"
                  aria-label={step < 0 ? 'Previous image' : 'Next image'}
                  title={step < 0 ? 'Previous image' : 'Next image'}
                  disabled={busy || !photos[current + step]}
                  onClick={() => {
                    setProblem(null)
                    setCurrent(current + step)
                  }}
                  className="icon-button bg-[var(--surface,#FFFFFF)]"
                >
                  {step < 0 ? (
                    <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
                  ) : (
                    <ChevronRightIcon className="h-5 w-5" aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-none flex-col gap-3 short:w-80 short:gap-2 sm:w-56 sm:gap-4">
          {several ? (
            <label className="field-label">
              {photos.length} photos
              <select
                value={collage ? 'collage' : 'series'}
                onChange={(event) => {
                  const chosen = event.target.value === 'collage'
                  setProblem(null)
                  setCollage(chosen)
                  if (chosen && !border) setBorder(0.04)
                }}
                disabled={busy}
                className="field"
              >
                <option value="series">An image for each photo</option>
                <option value="collage" disabled={photos.length > MAX_COLLAGE}>
                  {photos.length > MAX_COLLAGE
                    ? `One collage (up to ${MAX_COLLAGE} photos)`
                    : 'One collage'}
                </option>
              </select>
            </label>
          ) : null}
          <fieldset className="grid grid-cols-5 gap-1.5 sm:grid-cols-3 short:grid-cols-5">
            <legend className="mb-1.5 text-[13px] font-medium short:sr-only">Format</legend>
            {SOCIAL_TEMPLATES.map((item) => (
              <label
                key={item.id}
                className="flex min-h-12 cursor-pointer flex-col items-center justify-center rounded-xl border border-[var(--border,#E1D3B9)] px-1 py-1.5 text-center has-checked:border-[var(--primary,#A56A4A)] has-checked:bg-[var(--surface-subtle,#FBF7EF)] has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-focus"
              >
                <input
                  type="radio"
                  name="format"
                  className="sr-only"
                  checked={item.id === template.id}
                  onChange={() => setTemplate(item)}
                  disabled={busy}
                />
                <span className="text-[12px] font-semibold">{item.label}</span>
                <span className="text-[11px] text-[var(--text-muted,#6B645B)]">
                  {item.description}
                </span>
              </label>
            ))}
          </fieldset>

          {collage ? null : (
            <SegmentedChoice
              label="Photo in the format"
              name="whole"
              options={[
                { value: 'whole', label: 'Whole photo' },
                { value: 'fill', label: 'Fill' },
              ]}
              value={whole ? 'whole' : 'fill'}
              onChange={(value) => setWhole(value === 'whole')}
            />
          )}
          {movable ? (
            <label className="field-label">
              Section, or drag the photo
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(section * 100)}
                onChange={(event) => keep(Number(event.target.value) / 100)}
                disabled={busy}
                className="h-control w-full accent-primary"
              />
            </label>
          ) : null}

          {/* Nothing of it is seen if the photo fills everything. */}
          {!collage && !whole && !border ? null : (
            <fieldset className="flex flex-wrap items-center gap-2">
              <legend className="mb-1.5 text-[13px] font-medium short:sr-only">Background</legend>
              {BACKGROUNDS.map(({ color, name }) => (
                <button
                  key={color}
                  type="button"
                  aria-label={name}
                  title={name}
                  aria-pressed={color === background}
                  disabled={busy}
                  onClick={() => setBackground(color)}
                  className="h-9 w-9 flex-none rounded-full border border-[var(--border-strong,#B9A88A)] aria-pressed:ring-2 aria-pressed:ring-[var(--primary,#A56A4A)] aria-pressed:ring-offset-2"
                  style={{ backgroundColor: color }}
                />
              ))}
              <input
                type="color"
                aria-label="Own color"
                title="Own color"
                value={background}
                disabled={busy}
                onChange={(event) => setBackground(event.target.value)}
                className="h-9 w-12 flex-none cursor-pointer rounded-lg border border-[var(--border,#E1D3B9)] bg-transparent p-1 short:w-9"
              />
            </fieldset>
          )}

          <label className="field-label">
            Border: {Math.round(border * 100)} %
            <input
              type="range"
              min={0}
              max={15}
              value={Math.round(border * 100)}
              onChange={(event) => setBorder(Number(event.target.value) / 100)}
              disabled={busy}
              className="h-control w-full accent-primary"
            />
          </label>
          {collage ? (
            <label className="flex min-h-control items-center gap-2.5 text-body">
              <input
                type="checkbox"
                checked={fill}
                onChange={(event) => setFill(event.target.checked)}
                className="accent-primary"
              />
              Fill the space, and cut the edges off
            </label>
          ) : null}
        </div>
      </div>
    </ModalShell>,
    document.body
  )
}
