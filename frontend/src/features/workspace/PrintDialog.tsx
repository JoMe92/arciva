import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import { SkippedPhotos } from './SkippedPhotos'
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

type PrintablePhoto = Pick<Photo, 'id' | 'name' | 'thumbSrc' | 'aspectRatio' | 'hasEdits'>
type Progress = { completed: number; total: number }

const countPhotos = (count: number) => `${count} photo${count === 1 ? '' : 's'}`
const countPages = (count: number) => `${count} page${count === 1 ? '' : 's'}`

/** Arranges photos on paper and makes a PDF of it, which every device can print. */
export function PrintDialog({
  photos,
  projectId,
  onClose,
}: {
  photos: PrintablePhoto[]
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
      setError(reason instanceof Error ? reason.message : 'The pages could not be made.')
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
      setError('This device could not share the pages. The download still works.')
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
        title="Ready to print"
        subtitle={countPages(pages)}
        onClose={onClose}
        footerRight={
          <button type="button" onClick={onClose} className="btn btn--secondary">
            Done
          </button>
        }
      >
        <SkippedPhotos names={skipped} />
        <p className="text-body">
          Open the PDF and print it from there. Choose <strong>Actual size</strong> or 100 %, so
          that the margins are right.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {/* The app for phones shows no PDF. Other apps get it with "Share". */}
          {isNative() ? null : (
            <a href={pdf.url} target="_blank" rel="noreferrer" className="btn btn--primary">
              Open PDF
            </a>
          )}
          {canShare([pdf.file]) ? (
            <button type="button" onClick={() => void share()} className="btn btn--secondary">
              Share or print
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => triggerBrowserDownload(pdf.url, pdf.file.name)}
            className="btn btn--secondary"
          >
            Download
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
        title="Making the pages…"
        onClose={onClose}
        closeDisabled
        footerRight={
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="btn btn--secondary"
          >
            Cancel
          </button>
        }
      >
        <progress
          aria-label="Finished photos"
          value={progress.completed}
          max={progress.total}
          className="h-2 w-full accent-primary"
        />
        <p className="field-hint">
          {progress.completed} of {countPhotos(progress.total)}
        </p>
      </ModalShell>,
      document.body
    )
  }

  return createPortal(
    <ModalShell
      title={`Print ${countPhotos(photos.length)}`}
      subtitle={countPages(pages)}
      onClose={onClose}
      formId={formId}
      primaryLabel="Create PDF"
      primaryDisabled={!photos.length || !page.hasRoom}
    >
      <form id={formId} onSubmit={start} className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col items-center justify-center gap-2">
          <PagePreview layout={layout} photos={photos} />
          {photos.slice(0, layout.perPage).some((photo) => photo.hasEdits) ? (
            <p className="field-hint text-center">Your edits are not shown here, but printed.</p>
          ) : null}
        </div>
        <div className="space-y-3">
          {problem}
          <div className="grid grid-cols-2 gap-3">
            <label className="field-label">
              Paper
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
              Format
              <select
                value={layout.landscape ? 'landscape' : 'portrait'}
                onChange={(event) => change({ landscape: event.target.value === 'landscape' })}
                className="field"
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
            <label className="field-label">
              Photos per page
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
              Below each photo
              <select
                value={layout.caption}
                onChange={(event) =>
                  change({ caption: event.target.value as PrintLayout['caption'] })
                }
                className="field"
              >
                <option value="none">Nothing</option>
                <option value="name">File name</option>
                <option value="title">Title</option>
              </select>
            </label>
          </div>
          <label className="field-label">
            Margin: {layout.margin} mm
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
              Space between photos: {layout.gap} mm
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
            Turn photos to use the paper better
          </label>
          <label className="flex min-h-control items-center gap-2.5 text-body">
            <input
              type="checkbox"
              checked={layout.fill}
              onChange={(event) => change({ fill: event.target.checked })}
              className="accent-primary"
            />
            Fill the space, and cut the edges off
          </label>
          {page.hasRoom ? null : (
            <p role="alert" className="field-error">
              There is no room for the photos. Choose fewer photos per page, a smaller margin or
              larger paper.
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
      aria-label="The first page"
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
