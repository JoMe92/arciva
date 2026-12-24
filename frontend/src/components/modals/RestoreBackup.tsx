import { useEffect, useRef, useState } from 'react'
import { restoreBackup } from '../../shared/api/backups'
import type { ProjectApiResponse } from '../../shared/api/projects'

/** Makes a new project of a backup. */
export default function RestoreBackup({
  onRestored,
}: {
  onRestored: (project: ProjectApiResponse) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const [sent, setSent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => () => abortRef.current?.abort(), [])

  const restore = async (file: File) => {
    const controller = new AbortController()
    abortRef.current = controller
    setError(null)
    setSent(0)
    try {
      onRestored(await restoreBackup(file, { signal: controller.signal, onProgress: setSent }))
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(reason instanceof Error ? reason.message : 'Try it again.')
    } finally {
      setSent(null)
    }
  }

  return (
    <section className="border-t border-border pt-4" aria-label="From a backup">
      {sent === null ? (
        <>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="btn btn--secondary"
          >
            Restore a backup…
          </button>
          <p className="field-hint">
            Makes a new project of a backup file. Your other projects stay as they are.
          </p>
        </>
      ) : (
        <>
          <progress
            aria-label="Restoring the backup"
            value={sent < 1 ? sent : undefined}
            max={1}
            className="h-2 w-full accent-primary"
          />
          <div className="flex items-center justify-between gap-3">
            <p className="field-hint">
              {sent < 1 ? `Sending the backup: ${Math.floor(sent * 100)} %` : 'Unpacking…'}
            </p>
            {sent < 1 ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="btn btn--secondary"
              >
                Stop
              </button>
            ) : null}
          </div>
        </>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".zip,application/zip"
        aria-label="Backup file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // The same file can be chosen again.
          event.target.value = ''
          if (file) void restore(file)
        }}
      />
      {error ? (
        <p role="alert" className="field-error">
          The backup could not be restored. {error}
        </p>
      ) : null}
    </section>
  )
}
