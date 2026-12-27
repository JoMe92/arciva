import { useEffect, useState } from 'react'
import { CloseIcon } from '../features/workspace/components/icons'
import WarningIcon from '../shared/icons/WarningIcon'
import { formatPercent } from '../shared/format'
import { t } from '../shared/i18n'

/** How long something has been running, in whole seconds. */
function useSeconds(since: number | null): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (since === null) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [since])
  return since === null ? 0 : Math.max(0, Math.floor((now - since) / 1000))
}

const CARD =
  'max-w-full rounded-card border border-border bg-surface p-3 text-left text-text shadow-popover'

/**
 * Beside the place that is worked on: what happens, for how long already, and "Cancel". For
 * work that somebody waits for. It is said once to screen readers, and not every second.
 */
export function WorkMessage({
  title,
  since,
  loaded = null,
  waiting = 0,
  onCancel,
}: {
  /** What happens, with "…" at its end. */
  title: string
  /** When it began, as from `Date.now()`. Null if it has not yet. */
  since: number | null
  /** How much of what is needed the first time is loaded, from 0 to 1. */
  loaded?: number | null
  /** How many more begin after this. */
  waiting?: number
  onCancel: () => void
}) {
  const seconds = useSeconds(since)
  return (
    <div role="group" aria-label={title} className={`${CARD} work-message @container w-72`}>
      {/* With large letters, the button goes below, and the words are smaller to cover less. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="min-w-0 flex-1 basis-36 text-headline @max-[14rem]:text-footnote">
          {title}{' '}
          {seconds ? (
            <span className="whitespace-nowrap font-normal tabular-nums text-text-muted">
              {t('{value} s', { value: seconds })}
            </span>
          ) : null}
        </p>
        <button type="button" onClick={onCancel} className="btn btn--secondary btn--compact">
          {t('Cancel')}
        </button>
      </div>
      {loaded === null ? null : (
        <div className="mt-2">
          <progress aria-label={t('Loading the model')} max={1} value={loaded} />
          <p className="mt-1 text-footnote tabular-nums text-text-muted">
            {t('Loading the model, {value}', { value: formatPercent(loaded) })}
          </p>
        </div>
      )}
      {waiting ? (
        <p className="mt-1 text-footnote text-text-muted">
          {t('{value} more after this', { value: waiting })}
        </p>
      ) : null}
    </div>
  )
}

/** In the same place, if the work failed. Stays until it is closed. */
export function WorkFailed({
  message,
  onRetry,
  onClose,
}: {
  message: string
  /** Left out if the same would fail again. */
  onRetry?: () => void
  onClose: () => void
}) {
  return (
    // Wide and low, as a photo on a phone has little height beside the place.
    <div role="alert" className={`${CARD} w-88`}>
      <div className="flex flex-wrap items-center gap-2">
        <WarningIcon className="h-5 w-5 flex-none text-danger" aria-hidden="true" />
        <p className="min-w-0 flex-1 basis-24 text-body font-semibold">{message}</p>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="btn btn--secondary btn--compact">
            {t('Try again')}
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t('Close message')}
          title={t('Close message')}
          onClick={onClose}
          className="icon-button icon-button--plain"
        >
          <CloseIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
