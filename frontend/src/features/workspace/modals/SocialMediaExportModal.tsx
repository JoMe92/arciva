import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import OptionCards from '../../../components/OptionCards'
import SegmentedChoice from '../../../components/SegmentedChoice'
import ModalShell from '../../../components/modals/ModalShell'
import {
  deliveryLabel,
  downloadFiles,
  prefersSharing,
  prepareExport,
  shareWithDevice,
  type PreparedExport,
} from '../../../shared/share'
import { loadPhoto, nameOf, toFile } from '../deviceExport'
import type { QuickFixState } from '../quickFixState'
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
import { SliderControl } from '../components/QuickFixSlider'
import { ChevronLeftIcon, ChevronRightIcon } from '../components/icons'
import type { Photo } from '../types'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import { t } from '../../../shared/i18n'
import { formatNumber, formatPercent, formatSize } from '../../../shared/format'
import './SocialMediaExportModal.css'

const BACKGROUNDS = [
  { color: '#ffffff', name: t('White') },
  { color: '#f3ebdd', name: t('Sand') },
  { color: '#1f1e1b', name: t('Charcoal') },
  { color: '#000000', name: t('Black') },
]

const FORMATS = SOCIAL_TEMPLATES.map(({ id, label, description }) => ({
  value: id,
  title: label,
  text: description,
}))
const RATIOS = FORMATS.map(({ value, text }) => ({ value, label: text }))
const FILL = [
  { value: 'whole', label: t('Whole photo') },
  { value: 'fill', label: t('Fill') },
]

/** The photos of a collage need a little space between them. */
const COLLAGE_BORDER = 0.04

type Props = {
  onClose: () => void
  /** One photo, or several for a series or a collage. */
  photos: Photo[]
  /** The saved adjustments by photo. */
  adjustments: Record<string, QuickFixState>
}

/** Puts photos on a background, in the formats of social media. */
export function SocialMediaExportModal({ onClose, ...props }: Props) {
  // Changes behind the window must not start the images afresh.
  const [{ photos, adjustments }] = useState(props)
  const { compact } = useCompactLayout()
  const several = photos.length > 1
  const [collage, setCollage] = useState(false)
  const [current, setCurrent] = useState(0)
  const [template, setTemplate] = useState(SOCIAL_TEMPLATES[0])
  const chooseFormat = (id: string) => setTemplate(SOCIAL_TEMPLATES.find((item) => item.id === id)!)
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
  const [finished, setFinished] = useState<(PreparedExport & { settings: string }) | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const sharing = prefersSharing()
  const busy = made !== null
  const layout = collage ? `collage ${fill}` : whole || JSON.stringify(sections)
  const settings = `${template.id} ${background} ${border} ${layout}`
  // Files with other settings have to be made again.
  const prepared = finished?.settings === settings ? finished : null
  const shareFailed = prepared?.action === 'retry'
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
      setProblem(t('Could not load the photo. Close this window and try again.'))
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

  const share = async (files: File[]) => {
    const result = await shareWithDevice({ files })
    setFinished({ settings, files, action: result === 'failed' ? 'retry' : 'share' })
  }

  const download = () => {
    if (!prepared) return
    downloadFiles(prepared.files)
    if (shareFailed) setFinished({ ...prepared, action: 'share' })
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
    return files
  }

  const save = async () => {
    setProblem(null)
    try {
      if (prepared) {
        if (prepared.action === 'download') download()
        else await share(prepared.files)
        return
      }
      const series = several && !collage
      const name = `${nameOf(photos[0])}-${collage ? 'collage-' : ''}${template.label.toLowerCase()}`
      const files = series ? await makeSeries() : [await toFile(canvasRef.current!, name)]
      if (!files) return
      if (!sharing) return downloadFiles(files)
      const next = prepareExport(files)
      // A series takes too long for the share sheet to open on the first tap.
      if (series || next.action === 'download') setFinished({ settings, ...next })
      else await share(files)
    } catch (error) {
      if (abortRef.current?.signal.aborted) return
      console.error('Failed to create the social media image', error)
      setProblem(t('Could not create the image.'))
    }
  }

  const saveLabel = deliveryLabel[prepared?.action ?? (sharing ? 'share' : 'download')]
  const primaryLabel = busy
    ? t('{made} of {length}…', { made: formatNumber(made), length: formatNumber(photos.length) })
    : several && !collage && !prepared
      ? sharing
        ? t('Create {length} images', { length: formatNumber(photos.length) })
        : t('Download {length} images', { length: formatNumber(photos.length) })
      : saveLabel

  return createPortal(
    <ModalShell
      title={t('Social media image')}
      onClose={onClose}
      onPrimary={() => void save()}
      primaryLabel={primaryLabel}
      primaryDisabled={!ready || busy}
      nav={
        shareFailed ? (
          <p role="alert" className="message message--danger mx-4 mt-2 sm:mx-6">
            {t('This device could not share the export. Try again or download it.')}
          </p>
        ) : null
      }
      footerLeft={
        shareFailed ? (
          <button type="button" className="btn btn--secondary" onClick={download}>
            {t('Download')}
          </button>
        ) : null
      }
    >
      <div className="social-export flex min-w-0 flex-col gap-2 sm:flex-row sm:gap-4">
        <div
          className={`relative flex min-w-0 flex-none items-center justify-center rounded-card bg-surface-subtle p-2 sm:sticky sm:top-0 sm:flex-1 sm:self-start ${
            compact
              ? several
                ? 'h-[clamp(6rem,94dvh-33rem,18rem)] sm:h-[44dvh]'
                : 'h-[clamp(7rem,94dvh-30rem,20rem)] sm:h-[44dvh]'
              : 'h-[50dvh]'
          }`}
        >
          {problem ? (
            <p role="alert" className="text-center text-[13px]">
              {problem}
            </p>
          ) : null}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={
              collage
                ? t('{length} photos in one image as {label}, {description}', {
                    length: photos.length,
                    label: template.label,
                    description: template.description,
                  })
                : t('{value} as {label}, {description}', {
                    value: shown[0].name ?? t('Photo'),
                    label: template.label,
                    description: template.description,
                  })
            }
            onPointerDown={(event) => {
              if (!movable || busy) return
              event.currentTarget.setPointerCapture(event.pointerId)
              drag.current = { at: pointOf(event), from: section }
            }}
            onPointerMove={move}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            className={`max-h-full max-w-full border border-border ${movable ? 'cursor-grab touch-none active:cursor-grabbing' : ''} ${ready && !problem ? '' : 'hidden'}`}
          />
          {size && !problem ? (
            <span className="badge badge--photo pointer-events-none absolute bottom-3 left-1/2 w-max max-w-full -translate-x-1/2 tabular-nums">
              {formatSize(size.width, size.height, 'px')}
            </span>
          ) : null}
          {several && !collage ? (
            <div className="pointer-events-none absolute inset-x-2 flex justify-between">
              {[-1, 1].map((step) => (
                <button
                  key={step}
                  type="button"
                  aria-label={step < 0 ? t('Previous photo') : t('Next photo')}
                  title={step < 0 ? t('Previous photo') : t('Next photo')}
                  disabled={busy || !photos[current + step]}
                  onClick={() => {
                    setProblem(null)
                    setCurrent(current + step)
                  }}
                  className="icon-button pointer-events-auto bg-surface"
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

        <div
          className={`flex min-w-0 flex-none flex-col ${
            compact
              ? 'gap-2 sm:w-80 md:short:grid md:short:w-[34rem] md:short:grid-cols-2 md:short:items-end'
              : 'gap-4 sm:w-68'
          }`}
        >
          {several ? (
            <div>
              <SegmentedChoice
                label={t('{length} photos', { length: photos.length })}
                labelled
                wraps={compact}
                name="several"
                options={[
                  { value: 'series', label: t('One image each') },
                  {
                    value: 'collage',
                    label: t('All in one image'),
                    disabled: photos.length > MAX_COLLAGE,
                  },
                ]}
                value={collage ? 'collage' : 'series'}
                disabled={busy}
                onChange={(value) => {
                  const chosen = value === 'collage'
                  setProblem(null)
                  setCollage(chosen)
                  if (chosen && !border) setBorder(COLLAGE_BORDER)
                }}
              />
              {photos.length > MAX_COLLAGE ? (
                <p className="field-hint">
                  {t('Up to {MAX_COLLAGE} photos fit into one image.', { MAX_COLLAGE })}
                </p>
              ) : null}
            </div>
          ) : null}
          {compact ? (
            <SegmentedChoice
              label={t('Format')}
              labelled
              name="format"
              options={RATIOS}
              value={template.id}
              disabled={busy}
              wraps
              onChange={chooseFormat}
            />
          ) : (
            <OptionCards
              legend={t('Format')}
              name="format"
              options={FORMATS}
              value={template.id}
              disabled={busy}
              dense
              onChange={chooseFormat}
            />
          )}

          <SegmentedChoice
            label={t('Photo in its place')}
            labelled
            wraps={compact}
            name="whole"
            options={FILL}
            value={(collage ? fill : !whole) ? 'fill' : 'whole'}
            disabled={busy}
            onChange={(value) =>
              collage ? setFill(value === 'fill') : setWhole(value === 'whole')
            }
          />
          {movable ? (
            <div className="touch-panel">
              <SliderControl
                inline={compact}
                label={t('Section')}
                value={section}
                min={0}
                max={1}
                center={0.5}
                disabled={busy}
                onChange={keep}
              />
              <p className="field-hint">{t('Or drag the photo.')}</p>
            </div>
          ) : null}

          {/* Nothing of it is seen if the photo fills everything. */}
          {!collage && !whole && !border ? null : (
            <fieldset className="flex min-w-0 flex-wrap items-center gap-2">
              <legend className="field-label mb-1">{t('Background')}</legend>
              {BACKGROUNDS.map(({ color, name }) => (
                <button
                  key={color}
                  type="button"
                  aria-label={name}
                  title={name}
                  aria-pressed={color === background}
                  disabled={busy}
                  onClick={() => setBackground(color)}
                  className="color-swatch flex-none focus-visible:outline-offset-4"
                  style={{ backgroundColor: color }}
                />
              ))}
              <input
                type="color"
                aria-label={t('Own color')}
                title={t('Own color')}
                value={background}
                disabled={busy}
                onChange={(event) => setBackground(event.target.value)}
                className="h-control w-control flex-none cursor-pointer border border-border bg-transparent p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              />
            </fieldset>
          )}

          <div className="touch-panel">
            <SliderControl
              inline={compact}
              label={t('Border')}
              value={border}
              min={0}
              max={0.15}
              steps={15}
              initial={collage ? COLLAGE_BORDER : 0}
              format={formatPercent}
              disabled={busy}
              onChange={(value) => setBorder(Math.round(value * 100) / 100)}
            />
          </div>
        </div>
      </div>
    </ModalShell>,
    document.body
  )
}
