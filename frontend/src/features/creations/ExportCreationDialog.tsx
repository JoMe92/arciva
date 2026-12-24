import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../../components/modals/ModalShell'
import SegmentedChoice from '../../components/SegmentedChoice'
import { exportCreation, type CreationFormat, type CreationSize } from '../../shared/api/creations'
import { fetchExportedFile } from '../../shared/api/exports'
import { triggerBrowserDownload } from '../../shared/downloads'
import { canShare, prefersSharing } from '../../shared/share'

const FORMATS: { value: CreationFormat; label: string }[] = [
  { value: 'JPEG', label: 'JPEG' },
  { value: 'PNG', label: 'PNG' },
  { value: 'PDF', label: 'PDF' },
]

const HINTS: Record<CreationFormat, string> = {
  JPEG: 'For social media, messages and most print shops.',
  PNG: 'Without any loss, but with large files.',
  PDF: 'All pages in one file, for printing.',
}

/** Makes the finished files, and shares or saves them. */
export default function ExportCreationDialog({
  id,
  unit,
  pages,
  save,
  onClose,
}: {
  id: string
  unit: CreationSize['unit']
  pages: number
  /** Brings the last changes to the server. */
  save: () => Promise<boolean>
  onClose: () => void
}) {
  const formId = useId()
  const [format, setFormat] = useState<CreationFormat>(unit === 'mm' ? 'PDF' : 'JPEG')
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [files, setFiles] = useState<File[] | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])
  const sharing = prefersSharing()

  const make = async () => {
    const controller = new AbortController()
    abortRef.current = controller
    const { signal } = controller
    setError(null)
    setProgress('Saving…')
    try {
      if (!(await save())) throw new Error('The draft is not saved yet.')
      signal.throwIfAborted()
      if (!sharing) {
        const file = await exportCreation(
          id,
          { format },
          {
            signal,
            onProgress: ({ completed, total }) => setProgress(`${completed} of ${total} photos…`),
          }
        )
        triggerBrowserDownload(file.url, file.filename)
        onClose()
        return
      }
      // Phones can do little with an archive, so they get each image on its own.
      const made: File[] = []
      const parts = format === 'PDF' || pages === 1 ? [undefined] : [...Array(pages).keys()]
      for (const index of parts) {
        setProgress(index === undefined ? 'Creating the file…' : `${index + 1} of ${pages} images…`)
        const page = index === undefined ? undefined : index + 1
        made.push(
          await fetchExportedFile(await exportCreation(id, { format, page }, { signal }), signal)
        )
      }
      // The share sheet only opens right after a tap, which was too long ago.
      setFiles(made)
    } catch (reason) {
      if (signal.aborted) return
      setError(reason instanceof Error ? reason.message : 'Please try again.')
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
      title="Export"
      onClose={onClose}
      formId={formId}
      primaryLabel={progress ?? (files ? 'Share or save' : 'Export')}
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
          label="File"
          name="creation-format"
          options={FORMATS}
          value={format}
          onChange={(next) => {
            if (progress !== null) return
            setFormat(next)
            setFiles(null)
          }}
        />
        <p className="field-hint">
          {HINTS[format]}
          {pages > 1 && format !== 'PDF'
            ? ` ${pages} images${sharing ? '' : ' in a ZIP archive'}.`
            : ''}
        </p>
        {files ? (
          <p role="status" className="message message--success">
            {files.length === 1 ? 'The file is ready.' : `${files.length} images are ready.`}
          </p>
        ) : null}
        {error !== null ? (
          <p role="alert" className="message message--danger">
            Could not export the draft. {error}
          </p>
        ) : null}
      </form>
    </ModalShell>,
    document.body
  )
}
