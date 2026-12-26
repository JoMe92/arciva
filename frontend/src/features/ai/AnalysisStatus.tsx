import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useProgressSlot } from '../hub/progressSlot'
import ProgressButton from '../hub/components/ProgressButton'
import { CloseIcon } from '../workspace/components/icons'
import { countLabel } from '../hub/utils'
import { t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'

/** Says in the header that the AI still looks at photos, whose stars and texts appear later. */
export default function AnalysisStatus({ waiting }: { waiting: number }) {
  const slot = useProgressSlot()
  /** The most photos that waited, to tell how many of them are done. */
  const [most, setMost] = useState(0)
  const [open, setOpen] = useState(false)
  if (waiting > most) setMost(waiting)
  else if (most && !waiting) {
    setMost(0)
    setOpen(false)
  }
  if (!slot || !waiting) return null
  const title = t('The AI looks at {waiting}', { waiting: countLabel(waiting) })
  return (
    <>
      {createPortal(
        <ProgressButton
          percent={Math.floor((100 * (most - waiting)) / Math.max(most, 1))}
          text={t('AI {waiting}', { waiting: waiting.toLocaleString(LOCALE) })}
          unit={` ${t('left')}`}
          label={title}
          open={open}
          onClick={() => setOpen(!open)}
        />,
        slot
      )}
      {open ? (
        <div
          role="status"
          aria-label={t('AI analysis')}
          className="beside-agent fixed inset-x-3 top-[calc(var(--page-top)+4rem)] z-[60] mx-auto flex max-w-sm items-start gap-3 rounded-card border border-border bg-surface py-1 pl-4 pr-1 text-sm text-text shadow-xl lg:inset-x-auto lg:right-3 lg:top-[calc(var(--page-top)+4.5rem)] lg:w-80"
        >
          <div className="min-w-0 flex-1 py-2">
            <p className="font-semibold">{title}</p>
            <p className="text-xs text-text-muted">
              {t(
                'Descriptions, keywords and suggested stars appear one after another. You can go on working or close this page.'
              )}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('Hide AI analysis')}
            title={t('Hide AI analysis')}
            onClick={() => setOpen(false)}
            className="icon-button icon-button--plain"
          >
            <CloseIcon className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </>
  )
}
