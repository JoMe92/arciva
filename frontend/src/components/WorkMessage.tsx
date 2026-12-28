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
  '@container max-w-full rounded-card border border-border bg-surface text-left text-text shadow-popover'
/**
 * With large letters, a phone has little room beside the place: less space and smaller words, and
 * buttons only go below them if that does not help.
 */
const INSIDE = 'p-3 @max-[14rem]:px-2 @max-[14rem]:py-1'
const ROW = 'flex flex-wrap items-center gap-x-3 gap-y-1 @max-[14rem]:gap-x-2'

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
  const time = seconds ? t('{value} s', { value: seconds }) : null
  return (
    <div role="group" aria-label={title} className={`${CARD} work-message w-72`}>
      <div className={INSIDE}>
        <div className={ROW}>
          <p className="min-w-0 flex-1 basis-36 text-headline @max-[14rem]:basis-full @max-[14rem]:text-footnote @max-[14rem]:font-semibold">
            {title}{' '}
            {time ? (
              <span className="whitespace-nowrap font-normal tabular-nums text-text-muted @max-[14rem]:hidden">
                {time}
              </span>
            ) : null}
          </p>
          <button type="button" onClick={onCancel} className="btn btn--secondary btn--compact">
            {t('Cancel')}
          </button>
          {/* With large letters, there is room for it beside the button. */}
          <span className="hidden text-footnote tabular-nums text-text-muted @max-[14rem]:inline">
            {time}
          </span>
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
    <div role="alert" className={`${CARD} w-96`}>
      <div className={`${INSIDE} ${ROW} @max-[24rem]:gap-x-2`}>
        {/* On a phone with large letters, its room is needed for the words and the button. */}
        <WarningIcon
          className="h-5 w-5 flex-none text-danger @max-[14rem]:hidden"
          aria-hidden="true"
        />
        <p className="min-w-0 flex-1 basis-20 text-body font-semibold @max-[14rem]:basis-16 @max-[14rem]:text-footnote">
          {message}
        </p>
        {onRetry ? (
          <button
            type="button"
            onClick={onRetry}
            className="btn btn--secondary btn--compact @max-[14rem]:order-1 @max-[14rem]:min-h-[44px]"
          >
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
