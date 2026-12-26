import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { SkippedPhotos } from './SkippedPhotos'
import { LeftOutNote } from '../phone/PhoneNotes'
import { exportSelectedPhotos, fetchExportedFile, type PrintLayout } from '../../shared/api/exports'
import { triggerBrowserDownload } from '../../shared/downloads'
import { isNative } from '../../shared/native'
import { canShare } from '../../shared/share'
import { FULL_SIZE } from './exportPresets'
import {
  lastPrintLayout,
  pageOf,
  PAPERS,
  PER_PAGE,
  rememberPrintLayout,
  type Place,
} from './printLayout'
import type { Photo } from './types'
import { rich, t } from '../../shared/i18n'
import { countPages, countPhotos } from '../../shared/countPhotos'

type PrintablePhoto = Pick<Photo, 'id' | 'name' | 'thumbSrc' | 'aspectRatio' | 'hasEdits'>
type Progress = { completed: number; total: number }

/** Arranges photos on paper and makes a PDF of it, which every device can print. */
export function PrintDialog({
  photos,
  leftOut = 0,
  projectId,
  onClose,
}: {
  photos: PrintablePhoto[]
  /** Photos that the server does not have yet. */
  leftOut?: number
  projectId: string | null
  onClose: () => void
}) {
  const formId = useId()
  const [layout, setLayout] = useState(lastPrintLayout)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [pdf, setPdf] = useState<{ file: File; url: string } | null>(null)
  const [skipped, setSkipped] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])
  useEffect(() => () => (pdf ? URL.revokeObjectURL(pdf.url) : undefined), [pdf])

  const change = (patch: Partial<PrintLayout>) => setLayout((prev) => ({ ...prev, ...patch }))
  const page = pageOf(layout)
  const pages = Math.ceil((photos.length - skipped.length) / layout.perPage)

  const start = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!photos.length || !page.hasRoom) return
    const controller = new AbortController()
    abortRef.current = controller
    setError(null)
    setSkipped([])
    setProgress({ completed: 0, total: photos.length })
    rememberPrintLayout(layout)
    try {
      const exported = await exportSelectedPhotos(
        {
          ...FULL_SIZE,
          projectId,
          photoIds: photos.map((photo) => photo.id),
          includeEdits: true,
          // Paper takes away some of the sharpness of a screen.
          sharpening: 'standard',
          printPages: layout,
        },
        { signal: controller.signal, onProgress: setProgress, onSkipped: setSkipped }
      )
      const file = await fetchExportedFile(exported, controller.signal)
      setPdf({ file, url: URL.createObjectURL(file) })
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(reason instanceof Error ? reason.message : t('The pages could not be made.'))
    } finally {
      setProgress(null)
    }
  }

  const share = async () => {
    try {
      setError(null)
      await navigator.share({ files: [pdf!.file] })
    } catch (reason) {
      // Closing the share sheet is not a failure.
      if ((reason as Error)?.name === 'AbortError') return
      setError(t('This device could not share the pages. The download still works.'))
    }
  }

  const problem = error ? (
    <p role="alert" className="field-error">
      {error}
    </p>
  ) : null

  if (pdf) {
    return createPortal(
      <ModalShell
        title={t('Ready to print')}
        subtitle={countPages(pages)}
        onClose={onClose}
        footerRight={
          <button type="button" onClick={onClose} className="btn btn--secondary">
            {t('Done')}
          </button>
        }
      >
        <SkippedPhotos names={skipped} />
        <p className="text-body">
          {rich(
            'Open the PDF and print it from there. Choose <0>Actual size</0> or 100 %, so that the margins are right.',
            [<strong />]
          )}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {/* The app for phones shows no PDF. Other apps get it with "Share". */}
          {isNative() ? null : (
            <a href={pdf.url} target="_blank" rel="noreferrer" className="btn btn--primary">
              {t('Open PDF')}
            </a>
          )}
          {canShare([pdf.file]) ? (
            <button type="button" onClick={() => void share()} className="btn btn--secondary">
              {t('Share or print')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => triggerBrowserDownload(pdf.url, pdf.file.name)}
            className="btn btn--secondary"
          >
            {t('Download')}
          </button>
        </div>
        {problem}
      </ModalShell>,
      document.body
    )
  }

  if (progress) {
    return createPortal(
      <ModalShell
        title={t('Making the pages…')}
        onClose={onClose}
        closeDisabled
        footerRight={
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="btn btn--secondary"
          >
            {t('Cancel')}
          </button>
        }
      >
        <progress
          aria-label={t('Finished photos')}
          value={progress.completed}
          max={progress.total}
        />
        <p className="field-hint">
          {t('{completed} of {value}', {
            completed: progress.completed,
            value: countPhotos(progress.total),
          })}
        </p>
      </ModalShell>,
      document.body
    )
  }

  return createPortal(
    <ModalShell
      title={t('Print {value}', { value: countPhotos(photos.length) })}
      subtitle={countPages(pages)}
      onClose={onClose}
      formId={formId}
      primaryLabel={t('Create PDF')}
      primaryDisabled={!photos.length || !page.hasRoom}
    >
      <form id={formId} onSubmit={start} className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col items-center justify-center gap-2">
          <PagePreview layout={layout} photos={photos} />
          {photos.slice(0, layout.perPage).some((photo) => photo.hasEdits) ? (
            <p className="field-hint text-center">
              {t('Your edits are not shown here, but printed.')}
            </p>
          ) : null}
        </div>
        <div className="space-y-3">
          {problem}
          <LeftOutNote number={leftOut} />
          <div className="grid grid-cols-2 gap-3">
            <label className="field-label">
              {t('Paper')}
              <select
                value={layout.paper}
                onChange={(event) => change({ paper: event.target.value as PrintLayout['paper'] })}
                className="field"
              >
                {Object.entries(PAPERS).map(([paper, { label }]) => (
                  <option key={paper} value={paper}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              {t('Format')}
              <select
                value={layout.landscape ? 'landscape' : 'portrait'}
                onChange={(event) => change({ landscape: event.target.value === 'landscape' })}
                className="field"
              >
                <option value="portrait">{t('Portrait')}</option>
                <option value="landscape">{t('Landscape')}</option>
              </select>
            </label>
            <label className="field-label">
              {t('Photos per page')}
              <select
                value={layout.perPage}
                onChange={(event) =>
                  change({ perPage: Number(event.target.value) as PrintLayout['perPage'] })
                }
                className="field"
              >
                {PER_PAGE.map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-label">
              {t('Below each photo')}
              <select
                value={layout.caption}
                onChange={(event) =>
                  change({ caption: event.target.value as PrintLayout['caption'] })
                }
                className="field"
              >
                <option value="none">{t('Nothing')}</option>
                <option value="name">{t('File name')}</option>
                <option value="title">{t('Title')}</option>
              </select>
            </label>
          </div>
          <label className="field-label">
            {t('Margin: {margin} mm', { margin: layout.margin })}
            <input
              type="range"
              min={0}
              max={30}
              value={layout.margin}
              onChange={(event) => change({ margin: Number(event.target.value) })}
              className="h-control w-full accent-primary"
            />
          </label>
          {layout.perPage > 1 ? (
            <label className="field-label">
              {t('Space between photos: {gap} mm', { gap: layout.gap })}
              <input
                type="range"
                min={0}
                max={20}
                value={layout.gap}
                onChange={(event) => change({ gap: Number(event.target.value) })}
                className="h-control w-full accent-primary"
              />
            </label>
          ) : null}
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={layout.turn}
              onChange={(event) => change({ turn: event.target.checked })}
              className="accent-primary"
            />
            {t('Turn photos to use the paper better')}
          </label>
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={layout.fill}
              onChange={(event) => change({ fill: event.target.checked })}
              className="accent-primary"
            />
            {t('Fill the space, and cut the edges off')}
          </label>
          {page.hasRoom ? null : (
            <p role="alert" className="field-error">
              {t(
                'There is no room for the photos. Choose fewer photos per page, a smaller margin or larger paper.'
              )}
            </p>
          )}
        </div>
      </form>
    </ModalShell>,
    document.body
  )
}

/** The first page, from the small pictures. */
function PagePreview({ layout, photos }: { layout: PrintLayout; photos: PrintablePhoto[] }) {
  const page = pageOf(layout)
  return (
    <svg
      viewBox={`0 0 ${page.width} ${page.height}`}
      role="img"
      aria-label={t('The first page')}
      className="max-h-44 max-w-full border border-border bg-white shadow-sm sm:max-h-80"
      style={{ aspectRatio: `${page.width} / ${page.height}` }}
    >
      {page.hasRoom
        ? page.places.map((place, index) =>
            photos[index] ? (
              <PlacedPhoto
                key={photos[index].id}
                photo={photos[index]}
                place={place}
                layout={layout}
              />
            ) : null
          )
        : null}
    </svg>
  )
}

function PlacedPhoto({
  photo,
  place,
  layout,
}: {
  photo: PrintablePhoto
  place: Place
  layout: PrintLayout
}) {
  const ratio = photo.aspectRatio || 1.5
  const turned = layout.turn && (ratio - 1) * (place.width - place.height) < 0
  const [width, height] = turned ? [place.height, place.width] : [place.width, place.height]
  const middle = { x: place.x + place.width / 2, y: place.y + place.height / 2 }
  return (
    <image
      href={photo.thumbSrc ?? undefined}
      x={-width / 2}
      y={-height / 2}
      width={width}
      height={height}
      preserveAspectRatio={layout.fill ? 'xMidYMid slice' : 'xMidYMid meet'}
      transform={`translate(${middle.x} ${middle.y})${turned ? ' rotate(-90)' : ''}`}
    />
  )
}
