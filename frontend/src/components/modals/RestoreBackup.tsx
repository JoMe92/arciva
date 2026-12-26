import { useEffect, useRef, useState } from 'react'
import { restoreBackup } from '../../shared/api/backups'
import type { ProjectApiResponse } from '../../shared/api/projects'
import { t } from '../../shared/i18n'
import { formatPercent } from '../../shared/format'

/** Makes a new project of a backup. */
export default function RestoreBackup({
  onRestored,
  onBusyChange,
}: {
  onRestored: (project: ProjectApiResponse) => void
  /** While a backup is sent and unpacked, the dialog around it must not close. */
  onBusyChange?: (busy: boolean) => void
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
    onBusyChange?.(true)
    try {
      onRestored(await restoreBackup(file, { signal: controller.signal, onProgress: setSent }))
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(reason instanceof Error ? reason.message : t('Try it again.'))
    } finally {
      setSent(null)
      onBusyChange?.(false)
    }
  }

  return (
    <section aria-label={t('From a backup')}>
      {sent === null ? (
        <>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="btn btn--secondary"
          >
            {t('Restore a backup…')}
          </button>
          <p className="field-hint">
            {t('Makes a new project of a backup file. Your other projects stay as they are.')}
          </p>
        </>
      ) : (
        <>
          {sent < 1 ? (
            <progress aria-label={t('Restoring the backup')} value={sent} />
          ) : (
            <div
              role="progressbar"
              aria-label={t('Restoring the backup')}
              className="progress-unknown"
            />
          )}
          <div className="flex items-center justify-between gap-3">
            <p className="mt-1 text-footnote tabular-nums text-text-muted">
              {sent < 1
                ? t('Sending the backup: {value}', { value: formatPercent(sent) })
                : t('Unpacking…')}
            </p>
            {sent < 1 ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="btn btn--secondary"
              >
                {t('Stop', undefined, 'give up')}
              </button>
            ) : null}
          </div>
        </>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".zip,application/zip"
        aria-label={t('Backup file')}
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
          {t('The backup could not be restored. {error}', { error })}
        </p>
      ) : null}
    </section>
  )
}
