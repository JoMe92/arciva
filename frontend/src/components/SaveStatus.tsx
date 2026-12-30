import React from 'react'
import { countLabel } from '../features/hub/utils'
import { tryAgain, type SaveProblem } from '../shared/saving/outbox'
import { useOutbox } from '../shared/saving/useOutbox'
import { t } from '../shared/i18n'
import { formatNumber } from '../shared/format'

const WHY: Record<SaveProblem, string> = {
  offline: t('No connection'),
  server: t('The server does not answer'),
  'server-old': t('The server needs an update to save this'),
}

/**
 * Whether the changes of the user have arrived on the server, always in the same place.
 * `compact` only speaks up if something is wrong, as a phone has no room for more.
 */
export default function SaveStatus({ compact = false }: { compact?: boolean }) {
  const { waiting, problem, savedAt } = useOutbox()
  if (problem && waiting) {
    const what = t('{waiting} not saved yet', { waiting: countLabel(waiting) })
    const why = WHY[problem]
    return (
      <button
        type="button"
        onClick={tryAgain}
        title={t(
          '{why}. {what}. Arciva keeps the changes on this device and tries again by itself.',
          { why, what }
        )}
        className={`btn btn--secondary whitespace-nowrap border-danger-border bg-danger-surface px-3 text-footnote text-danger ${compact ? '' : 'btn--compact'}`}
      >
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-current" />
        <span role="status">
          <span className="sr-only">{`${why}. `}</span>
          {compact ? t('{waiting} unsaved', { waiting: formatNumber(waiting) }) : what}
        </span>
        <span className={compact ? 'sr-only' : 'underline'}>{t('Try again')}</span>
      </button>
    )
  }
  if (compact) return null
  return (
    <span
      role="status"
      className="w-14 flex-shrink-0 text-right text-[12px] text-text-muted"
    >
      {waiting ? t('Saving…') : savedAt ? t('Saved') : ''}
    </span>
  )
}
