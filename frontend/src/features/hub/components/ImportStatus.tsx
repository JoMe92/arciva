import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { forgetImport, retryImport, useImport } from '../importPhotos'
import { countLabel } from '../utils'

const SHOWN_NAMES = 3

/** Shows on every page how far the import is, and what did not arrive. */
export default function ImportStatus() {
  const queryClient = useQueryClient()
  const state = useImport()
  const [hiddenTotal, setHiddenTotal] = useState(0)

  if (!state) return null
  const { running, total, done, known, percent, failed } = state
  // Comes back when it ends or when more photos are added.
  if (running && hiddenTotal === total) return null

  const title = running
    ? `Importing ${Math.min(done + failed.length + 1, total)} of ${total}`
    : failed.length
      ? `${countLabel(failed.length)} not imported`
      : `${countLabel(done)} imported`
  const names = failed.slice(0, SHOWN_NAMES).map(({ name }) => name)

  return (
    <div
      role="status"
      aria-label="Import"
      className="beside-agent fixed inset-x-3 bottom-24 z-[60] mx-auto max-w-sm rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] py-1 pl-4 pr-1 text-sm text-[var(--text,#1F1E1B)] shadow-xl short:bottom-16 lg:inset-x-auto lg:bottom-6 lg:right-3 lg:w-72"
    >
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{title}</p>
          {running ? (
            <div
              role="progressbar"
              aria-label="Imported photos"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--sand-100,#F3EBDD)]"
            >
              <div
                className="h-full rounded-full bg-[var(--primary,#A56A4A)] transition-[width]"
                style={{ width: `${percent}%` }}
              />
            </div>
          ) : known ? (
            <p className="text-xs text-[var(--text-muted,#6B645B)]">
              {known === done
                ? `${known === 1 ? 'It was' : 'All were'} already in your library`
                : `${known} of them ${known === 1 ? 'was' : 'were'} already in your library`}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          aria-label={running ? 'Hide import' : 'Close import'}
          onClick={() => (running ? setHiddenTotal(total) : forgetImport())}
          className="h-11 w-11 flex-shrink-0 text-lg"
        >
          ×
        </button>
      </div>
      {failed.length && !running ? (
        <div className="pb-1 pr-3">
          <p className="break-words text-xs text-[var(--text-muted,#6B645B)]">
            {names.join(', ')}
            {failed.length > SHOWN_NAMES ? ` and ${failed.length - SHOWN_NAMES} more` : ''}
          </p>
          <p className="mt-1 text-xs text-[var(--danger,#C73A37)]">{failed[0].reason}</p>
          <button
            type="button"
            onClick={() => retryImport(queryClient)}
            className="mt-2 h-11 w-full rounded-full bg-[var(--primary,#A56A4A)] font-semibold text-[var(--primary-contrast,#FFFFFF)]"
          >
            Try again
          </button>
        </div>
      ) : null}
    </div>
  )
}
