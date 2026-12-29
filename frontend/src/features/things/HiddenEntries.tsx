import EmptyState from '../../components/EmptyState'
import PeopleIcon from '../../shared/icons/PeopleIcon'
import { t } from '../../shared/i18n'

/** Temporarily include hidden entries. The same switch stays in the tab order in both views. */
export default function HiddenEntries({
  shown,
  empty,
  onChange,
}: {
  shown: boolean
  empty: boolean
  onChange: (shown: boolean) => void
}) {
  return (
    <div className={empty ? 'm-auto flex min-w-0 flex-col items-center' : 'self-start'}>
      {empty ? (
        <EmptyState icon={<PeopleIcon />} title={t('All entries are hidden')}>
          {t('You can show them here until you leave this page.')}
        </EmptyState>
      ) : null}
      <button type="button" aria-pressed={shown} onClick={() => onChange(!shown)} className="chip">
        {t('Show hidden')}
      </button>
    </div>
  )
}
