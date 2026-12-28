import { allowBackup } from '../../shared/backup'
import { t } from '../../shared/i18n'
import { problems } from './problems'
import { useBackup, useBackupChange } from './useBackup'

/** Without a server: which photos Android shows, and the way to more. Nothing if it shows all. */
export default function PhoneAccess() {
  const { data } = useBackup()
  const change = useBackupChange()
  if (!data || data.permitted) return null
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
        className="btn btn--secondary"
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
