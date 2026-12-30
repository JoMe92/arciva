import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import SegmentedChoice from '../../components/SegmentedChoice'
import { exportCreation, type CreationFormat, type CreationSize } from '../../shared/api/creations'
import { fetchExportedFiles, type ExportedFile } from '../../shared/api/exports'
import { triggerBrowserDownload } from '../../shared/downloads'
import {
  deliveryLabel,
  downloadFiles,
  prefersSharing,
  prepareExport,
  shareWithDevice,
  type PreparedExport,
} from '../../shared/share'
import { t } from '../../shared/i18n'
import { formatNumber, formatPercent } from '../../shared/format'

const FORMATS: { value: CreationFormat; label: string }[] = [
  { value: 'JPEG', label: 'JPEG' },
  { value: 'PNG', label: 'PNG' },
  { value: 'PDF', label: 'PDF' },
]
const FILM_FORMATS = [{ value: 'MP4' as const, label: t('Film (MP4)') }, ...FORMATS]
/** Formats that have all pages in one file. */
const ONE_FILE: CreationFormat[] = ['PDF', 'MP4']

const HINTS: Record<CreationFormat, string> = {
  JPEG: t('For social media, messages and most print shops.'),
  PNG: t('Without any loss, but with large files.'),
  PDF: t('All pages in one file, for printing.'),
  MP4: t(
    'Full HD, for phones, televisions and social media. A minute of film can take several minutes.'
  ),
}

const BLEEDS = [0, 2, 3, 5].map((width) => ({
  value: String(width),
  label: width ? t('{width} mm', { width }) : t('None', undefined, 'margin'),
}))

/** Makes the finished files, and shares or saves them. */
export default function ExportCreationDialog({
  id,
  unit,
  pages,
  film = false,
  save,
  onClose,
}: {
  id: string
  unit: CreationSize['unit']
  pages: number
  film?: boolean
  /** Brings the last changes to the server. */
  save: () => Promise<boolean>
  onClose: () => void
}) {
  const formId = useId()
  const [format, setFormat] = useState<CreationFormat>(
    film ? 'MP4' : unit === 'mm' ? 'PDF' : 'JPEG'
  )
  const [bleed, setBleed] = useState(0)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState<PreparedExport | null>(null)
  const files = ready?.files
  const shareFailed = ready?.action === 'retry'
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])
  const sharing = prefersSharing()
  const paper = unit === 'mm' && bleed ? { bleed } : {}

  const make = async () => {
    const controller = new AbortController()
    abortRef.current = controller
    const { signal } = controller
    setError(null)
    setProgress(t('Saving…'))
    try {
      if (!(await save())) throw new Error(t('The draft is not saved yet.'))
      signal.throwIfAborted()
      if (!sharing) {
        const file = await exportCreation(
          id,
          { format, ...paper },
          {
            signal,
            onProgress: ({ completed, total, percent = 0 }) =>
              setProgress(
                format === 'MP4'
                  ? t('Making the film, {percent}', { percent: formatPercent(percent / 100) })
                  : t('{completed} of {total} photos…', {
                      completed: formatNumber(completed),
                      total: formatNumber(total),
                    })
              ),
          }
        )
        triggerBrowserDownload(file.url, file.filename)
        onClose()
        return
      }
      // Phones can do little with an archive, so they get each image on its own.
      const made: ExportedFile[] = []
      const parts =
        ONE_FILE.includes(format) || pages === 1 ? [undefined] : [...Array(pages).keys()]
      for (const index of parts) {
        setProgress(
          index === undefined
            ? t('Creating the file…')
            : t('{value} of {pages} images…', { value: index + 1, pages })
        )
        const page = index === undefined ? undefined : index + 1
        made.push(
          await exportCreation(
            id,
            { format, page, ...paper },
            {
              signal,
              onProgress:
                format === 'MP4'
                  ? ({ percent = 0 }) =>
                      setProgress(
                        t('Making the film, {percent}', { percent: formatPercent(percent / 100) })
                      )
                  : undefined,
            }
          )
        )
      }
      // The share sheet only opens right after a tap, which was too long ago.
      setReady(prepareExport(await fetchExportedFiles(made, signal)))
    } catch (reason) {
      if (signal.aborted) return
      setError(reason instanceof Error ? reason.message : t('Please try again.'))
    } finally {
      if (!signal.aborted) setProgress(null)
    }
  }

  const download = () => {
    if (!files) return
    downloadFiles(files)
    onClose()
  }

  const deliver = async () => {
    if (!ready) return make()
    if (ready.action === 'download') return download()
    const result = await shareWithDevice({ files: ready.files })
    if (result === 'shared') onClose()
    else
      setReady((current) =>
        current === ready ? { ...ready, action: result === 'failed' ? 'retry' : 'share' } : current
      )
  }

  const action = ready ? deliveryLabel[ready.action] : t('Export')

  return createPortal(
    <ModalShell
      title={t('Export')}
      onClose={onClose}
      formId={formId}
      primaryLabel={progress ?? action}
      primaryDisabled={progress !== null}
      footerLeft={
        shareFailed ? (
          <button type="button" className="btn btn--secondary" onClick={download}>
            {t('Download')}
          </button>
        ) : null
      }
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          if (progress !== null) return
          void deliver()
        }}
        className="draft-export space-y-2"
      >
        <SegmentedChoice
          wraps
          label={t('File')}
          name="creation-format"
          options={film ? FILM_FORMATS : FORMATS}
          value={format}
          disabled={progress !== null}
          onChange={(next) => {
            setFormat(next)
            setReady(null)
          }}
        />
        <p className="field-hint">
          {HINTS[format]}
          {pages > 1 && !ONE_FILE.includes(format)
            ? ` ${sharing ? t('{pages} images.', { pages }) : t('{pages} images in a ZIP archive.', { pages })}`
            : ''}
        </p>
        {unit === 'mm' ? (
          <div>
            <SegmentedChoice
              wraps
              label={t('Extra paper on each side')}
              labelled
              name="creation-bleed"
              options={BLEEDS}
              value={String(bleed)}
              disabled={progress !== null}
              onChange={(value) => {
                setBleed(Number(value))
                setReady(null)
              }}
            />
            <p className="field-hint">
              {t('Print shops often ask for 3 mm and cut it off. Photos at an edge go on into it.')}
            </p>
          </div>
        ) : null}
        {shareFailed ? (
          <p role="alert" className="message message--danger">
            {t('This device could not share the export. Try again or download it.')}
          </p>
        ) : files ? (
          <p role="status" className="message message--success">
            {files.length === 1
              ? t('The file is ready.')
              : t('{length} images are ready.', { length: formatNumber(files.length) })}
          </p>
        ) : null}
        {error !== null ? (
          <p role="alert" className="message message--danger">
            {t('Could not export the draft. {error}', { error })}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
