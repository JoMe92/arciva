import { useState } from 'react'
import { AppHeader, BottomNav } from '../components/AppNav'
import { SimpleBackup } from '../components/BackupSettings'
import EmptyState from '../components/EmptyState'
import FreeSpaceDialog from '../components/FreeSpaceDialog'
import PageTitle from '../components/PageTitle'
import { useAuth } from '../features/auth/AuthContext'
import MobileDataCard from '../features/phone/MobileDataCard'
import PhoneLeftovers from '../features/phone/PhoneLeftovers'
import RuleCard from '../features/phone/RuleCard'
import RuleDialog from '../features/phone/RuleDialog'
import { problems } from '../features/phone/problems'
import { useBackup, useBackupChange, withPermission } from '../features/phone/useBackup'
import { changeBackup, confirmRules, type BackupStatus } from '../shared/backup'
import { countPhotos as photos } from '../shared/countPhotos'
import { formatBytes } from '../shared/formatBytes'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { PhoneIcon } from '../shared/icons/PhoneIcon'
import { hasPlugin } from '../shared/native'
import { t } from '../shared/i18n'

const SHOWN = 20

/** The rules of the backup, and how far each of them is. */
function Rules({ status }: { status: BackupStatus }) {
  const [adding, setAdding] = useState(false)
  const [freeing, setFreeing] = useState(false)
  const change = useBackupChange()
  const { user } = useAuth()
  const rules = status.rules ?? []
  const albums = status.albums ?? []
  const tooLarge = status.tooLarge ?? []
  const problem =
    status.enabled && status.problem ? (problems()[status.problem] ?? status.problem) : null
  const { sending } = status
  // Until this account has confirmed them, it does not see whose projects they fill.
  const others = Boolean(status.account && user && status.account !== user.id)
  const enabled = status.enabled && !others
  if (!rules.length)
    return (
      <div className="m-auto">
        <EmptyState
          icon={<PhoneIcon />}
          title={t('No backup yet')}
          action={{ label: t('Set up the backup'), onSelect: () => setAdding(true) }}
        >
          {t(
            'Choose albums of this phone. New photos and videos then go to Arciva by themselves, also while the app is closed.'
          )}
        </EmptyState>
        {adding ? <RuleDialog status={status} onClose={() => setAdding(false)} /> : null}
      </div>
    )
  return (
    <>
      <label className="flex min-h-control max-w-xl items-center justify-between gap-3 text-body">
        {t('Back up new photos and videos')}
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={enabled}
          disabled={change.isPending}
          onChange={({ target }) =>
            change.mutate(
              target.checked
                ? withPermission(confirmRules, problems()['not-permitted'])
                : () => changeBackup({ enabled: false })
            )
          }
        />
      </label>
      {enabled ? null : (
        <p className="message">
          {others
            ? t(
                'Another account has set up the backup of this phone. Turn it on to use its albums with your account.'
              )
            : t(
                'The rules wait. Turn the backup on to use them with this server and this account.'
              )}
        </p>
      )}
      {problem ? <p className="message message--warning">{problem}</p> : null}
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
      {sending ? (
        <p role="status" className="truncate text-footnote text-text-muted">
          {t('Sending now')}: {sending.name} ·{' '}
          {Math.floor((100 * sending.sent) / Math.max(sending.size, 1))}%
        </p>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {(others ? [] : rules).map((rule) => (
          <RuleCard key={rule.id} rule={rule} albums={albums} status={status} />
        ))}
      </div>
      <div className="space-y-2 text-body">
        {status.uncovered ? (
          <p>
            {t('{photos} on this phone belong to no rule and are not backed up.', {
              photos: photos(status.uncovered),
            })}
          </p>
        ) : null}
        {tooLarge.length ? (
          <details className="message message--warning">
            <summary>
              {status.limitBytes
                ? t('{files} larger than the server accepts ({limit})', {
                    files: photos(tooLarge.length),
                    limit: formatBytes(status.limitBytes),
                  })
                : t('{files} larger than the server accepts', { files: photos(tooLarge.length) })}
            </summary>
            <ul className="mt-2 space-y-1 break-words">
              {tooLarge.slice(0, SHOWN).map(({ name, size }, index) => (
                <li key={index}>
                  {name}, {formatBytes(size)}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn--secondary" onClick={() => setAdding(true)}>
          {t('Add rule')}
        </button>
        {status.done ? (
          <button type="button" className="btn btn--secondary" onClick={() => setFreeing(true)}>
            {t('Free up space')}
          </button>
        ) : null}
      </div>
      <p className="field-hint">
        {t('Photos you delete in Arciva stay on the phone and are not sent again.')}
      </p>
      {adding ? <RuleDialog status={status} onClose={() => setAdding(false)} /> : null}
      {freeing ? <FreeSpaceDialog onClose={() => setFreeing(false)} /> : null}
    </>
  )
}

/** What the app does with the photos of this phone. */
export default function ThisPhone() {
  const { compact } = useCompactLayout()
  const { data, error, refetch } = useBackup()
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('This phone')} />
      <main className="safe-x min-h-0 flex-1 overflow-y-auto">
        <div className="page flex min-h-full flex-col gap-4">
          <PageTitle>{t('This phone')}</PageTitle>
          {!hasPlugin('ArcivaBackup') ? (
            <div className="m-auto">
              <EmptyState icon={<PhoneIcon />} title={t('Only in the app')}>
                {t('The app for phones shows the backup of its photos here.')}
              </EmptyState>
            </div>
          ) : data ? (
            <>
              {data.rules ? <Rules status={data} /> : <SimpleBackup data={data} />}
              <MobileDataCard />
              <PhoneLeftovers />
            </>
          ) : error ? (
            <div className="m-auto text-center text-body">
              <p role="alert">{error.message}</p>
              <button type="button" onClick={() => void refetch()} className="btn btn--plain">
                {t('Try again')}
              </button>
            </div>
          ) : (
            <p role="status" className="m-auto text-body text-text-muted">
              {t('Loading…')}
            </p>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
