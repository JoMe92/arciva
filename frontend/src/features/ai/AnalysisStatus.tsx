import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useProgressSlot } from '../hub/progressSlot'
import ProgressButton from '../hub/components/ProgressButton'
import { countLabel } from '../hub/utils'
import { t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'

/** Says in the header that the AI still looks at photos, whose stars and texts appear later. */
export default function AnalysisStatus({ waiting }: { waiting: number }) {
  const slot = useProgressSlot()
  /** The most photos that waited, to tell how many of them are done. */
  const [most, setMost] = useState(0)
  if (waiting > most) setMost(waiting)
  else if (most && !waiting) setMost(0)
  if (!slot || !waiting) return null
  const title = t('The AI looks at {waiting}', { waiting: countLabel(waiting) })
  return createPortal(
    <ProgressButton
      percent={Math.floor((100 * (most - waiting)) / Math.max(most, 1))}
      text={t('AI {waiting}', { waiting: waiting.toLocaleString(LOCALE) })}
      unit={t('left')}
      label={title}
      name={t('AI analysis')}
    >
      {() => (
        <div className="space-y-1">
          <p className="text-subhead">{title}</p>
          <p className="text-caption text-text-muted">
            {t(
              'Descriptions, keywords and suggested stars appear one after another. You can go on working. Nothing is lost if you close Arciva.'
            )}
          </p>
        </div>
      )}
    </ProgressButton>,
    slot
  )
}
