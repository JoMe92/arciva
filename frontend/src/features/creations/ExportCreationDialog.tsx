import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import SegmentedChoice from '../../components/SegmentedChoice'
import { exportCreation, type CreationFormat, type CreationSize } from '../../shared/api/creations'
import { fetchExportedFile } from '../../shared/api/exports'
import { triggerBrowserDownload } from '../../shared/downloads'
import { canShare, prefersSharing } from '../../shared/share'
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
  const [files, setFiles] = useState<File[] | null>(null)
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
      const made: File[] = []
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
          await fetchExportedFile(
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
            ),
            signal
          )
        )
      }
      // The share sheet only opens right after a tap, which was too long ago.
      setFiles(made)
    } catch (reason) {
      if (signal.aborted) return
      setError(reason instanceof Error ? reason.message : t('Please try again.'))
    } finally {
      if (!signal.aborted) setProgress(null)
    }
  }

  const deliver = async (ready: File[]) => {
    if (canShare(ready)) {
      try {
        await navigator.share({ files: ready })
        onClose()
        return
      } catch (reason) {
        // Closing the share sheet is not a failure.
        if ((reason as Error)?.name === 'AbortError') return
      }
    }
    for (const file of ready) {
      const url = URL.createObjectURL(file)
      triggerBrowserDownload(url, file.name)
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
    }
    onClose()
  }

  return createPortal(
    <ModalShell
      title={t('Export')}
      onClose={onClose}
      formId={formId}
      primaryLabel={progress ?? (files ? t('Share or save') : t('Export'))}
      primaryDisabled={progress !== null}
    >
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault()
          if (progress !== null) return
          void (files ? deliver(files) : make())
        }}
        className="space-y-2"
      >
        <SegmentedChoice
          label={t('File')}
          name="creation-format"
          options={film ? FILM_FORMATS : FORMATS}
          value={format}
          onChange={(next) => {
            if (progress !== null) return
            setFormat(next)
            setFiles(null)
          }}
        />
        <p className="field-hint">
          {HINTS[format]}
          {pages > 1 && !ONE_FILE.includes(format)
            ? ` ${sharing ? t('{pages} images.', { pages }) : t('{pages} images in a ZIP archive.', { pages })}`
            : ''}
        </p>
        {unit === 'mm' ? (
          <label className="field-label">
            {t('Extra paper on each side')}
            <select
              value={bleed}
              disabled={progress !== null}
              onChange={({ target }) => {
                setBleed(Number(target.value))
                setFiles(null)
              }}
              className="field"
            >
              <option value={0}>{t('None', undefined, 'margin')}</option>
              {[2, 3, 5].map((width) => (
                <option key={width} value={width}>
                  {t('{width} mm', { width })}
                </option>
              ))}
            </select>
            <span className="field-hint">
              {t('Print shops often ask for 3 mm and cut it off. Photos at an edge go on into it.')}
            </span>
          </label>
        ) : null}
        {files ? (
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
