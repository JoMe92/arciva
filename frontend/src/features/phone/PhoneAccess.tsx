import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { allowPhotos } from '../../shared/backup'
import { t } from '../../shared/i18n'
import { untilLooked } from '../../shared/library'
import { problems } from './problems'
import { useBackup, useBackupChange } from './useBackup'

/** A usual gallery is read before anybody has seen that. */
const PATIENCE_MS = 500

/** Whether the app still reads the gallery, which takes seconds with very many photos. */
function useReading(permitted: boolean | undefined) {
  const [reading, setReading] = useState(false)
  useEffect(() => {
    if (permitted === false) return
    const timer = setTimeout(() => setReading(true), PATIENCE_MS)
    let isShown = true
    void untilLooked().finally(() => {
      clearTimeout(timer)
      if (isShown) setReading(false)
    })
    return () => {
      isShown = false
      clearTimeout(timer)
    }
  }, [permitted])
  return reading && permitted !== false
}

/** Instead of photos: they are still to come, or Android does not show them. */
export function NoPhotosYet() {
  const { data } = useBackup()
  return useReading(data?.permitted) ? (
    <p role="status" className="message">
      {t('Arciva is still reading the gallery of this phone. Your photos will appear here.')}
    </p>
  ) : (
    <PhoneAccess />
  )
}

/** At the start, access to the gallery comes before creating a project by hand. */
export default function PhoneAccess({ start = false }: { start?: boolean }) {
  const { data } = useBackup()
  const change = useBackupChange({ isBrief: true })
  if (!data) return null
  if (data.permitted)
    return start ? (
      <Link to="/this-phone" className="btn btn--primary">
        {t('Choose albums')}
      </Link>
    ) : null
  const ask = async () => {
    const status = await allowPhotos(data)
    // After two refusals, Android does not ask any more.
    if (!status.permitted && !status.selected) throw new Error(problems()['not-permitted'])
    return status
  }
  return (
    <div className="space-y-3">
      <p className="message">
        {data.selected
          ? t(
              'Arciva shows only the photos that you have selected. New ones do not come by themselves.'
            )
          : t('Arciva may not see the photos of this phone yet.')}
      </p>
      <button
        type="button"
        className={start ? 'btn btn--primary' : 'btn btn--secondary'}
        disabled={change.isPending}
        onClick={() => change.mutate(ask)}
      >
        {data.selected ? t('Select more or allow all…') : t('Allow photos…')}
      </button>
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
    </div>
  )
}
