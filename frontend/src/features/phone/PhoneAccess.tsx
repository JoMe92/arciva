import { Link } from 'react-router-dom'
import { allowBackup } from '../../shared/backup'
import { t } from '../../shared/i18n'
import { problems } from './problems'
import { useBackup, useBackupChange } from './useBackup'

/** At the start, access to the gallery comes before creating a project by hand. */
export default function PhoneAccess({ start = false }: { start?: boolean }) {
  const { data } = useBackup()
  const change = useBackupChange()
  if (!data) return null
  if (data.permitted)
    return start ? (
      <Link to="/this-phone" className="btn btn--primary">
        {t('Choose albums')}
      </Link>
    ) : null
  const ask = async () => {
    const status = await allowBackup()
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
