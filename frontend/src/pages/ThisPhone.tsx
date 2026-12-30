import { useState } from 'react'
import { AppHeader, BottomNav } from '../components/AppNav'
import { SimpleBackup } from '../components/BackupSettings'
import Disclosure from '../components/Disclosure'
import EmptyState from '../components/EmptyState'
import FreeSpaceDialog from '../components/FreeSpaceDialog'
import Loading from '../components/Loading'
import PageTitle from '../components/PageTitle'
import EditsFileCard from '../features/phone/EditsFileCard'
import MobileDataCard from '../features/phone/MobileDataCard'
import OtherLogin from '../features/phone/OtherLogin'
import PhoneAlbums from '../features/phone/PhoneAlbums'
import PhoneLeftovers from '../features/phone/PhoneLeftovers'
import StateSign from '../components/StateSign'
import SwitchRow from '../components/SwitchRow'
import RuleCard from '../features/phone/RuleCard'
import RuleDialog from '../features/phone/RuleDialog'
import SortOutLink from '../features/phone/SortOutLink'
import { problems } from '../features/phone/problems'
import { useBackup, useBackupChange, withPermission } from '../features/phone/useBackup'
import { changeBackup, confirmRules, type BackupStatus } from '../shared/backup'
import { countPhotos as photos } from '../shared/countPhotos'
import { formatBytes, formatPercent } from '../shared/format'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { PhoneIcon } from '../shared/icons/PhoneIcon'
import { canDo, useLibraryOpen } from '../shared/library'
import { hasPlugin, isCloudPaused } from '../shared/native'
import { t } from '../shared/i18n'
import LoadFailed from '../components/LoadFailed'

const SHOWN = 20

function Rules({ status }: { status: BackupStatus }) {
  const [adding, setAdding] = useState(false)
  // Beside the list and not in it: the list changes as soon as the first rule is there, which can
  // be while the dialog still saves. A dialog that goes away then would never close.
  return (
    <>
      <RuleList status={status} onAdd={() => setAdding(true)} />
      {adding ? <RuleDialog status={status} onClose={() => setAdding(false)} /> : null}
    </>
  )
}

/** The rules of the backup, and how far each of them is. */
function RuleList({ status, onAdd }: { status: BackupStatus; onAdd: () => void }) {
  const [freeing, setFreeing] = useState(false)
  const change = useBackupChange()
  const rules = status.rules ?? []
  const albums = status.albums ?? []
  const tooLarge = status.tooLarge ?? []
  const problem =
    status.enabled && status.problem ? (problems()[status.problem] ?? status.problem) : null
  const { sending } = status
  // An app from before does not say whose rules these are.
  if (status.account === undefined && status.enabled && !rules.length)
    return (
      <p className="message">
        {t('Update the app to see and change the rules of the backup here.')}
      </p>
    )
  const others = status.othersBackup ? (
    <p className="message">
      {t(
        'Another account backs up this phone at the moment. If you turn on the backup for your account, theirs waits until they turn it on again.'
      )}
    </p>
  ) : null
  if (!rules.length)
    return (
      <div className="m-auto space-y-4">
        {others}
        <EmptyState
          icon={<PhoneIcon />}
          title={t('No backup yet')}
          action={{ label: t('Set up the backup'), onSelect: onAdd }}
        >
          {t(
            'Choose albums of this phone. New photos and videos then go to Arciva by themselves, also while the app is closed.'
          )}
        </EmptyState>
      </div>
    )
  return (
    <>
      <div className="max-w-xl">
        <SwitchRow
          label={t('Back up new photos and videos')}
          checked={status.enabled}
          disabled={change.isPending}
          onChange={(wanted) =>
            change.mutate(
              wanted
                ? withPermission(confirmRules, problems()['not-permitted'])
                : () => changeBackup({ enabled: false })
            )
          }
        />
      </div>
      {status.enabled
        ? null
        : (others ?? (
            <p className="message">
              {t(
                'The rules wait. Turn the backup on to use them with this server and this account.'
              )}
            </p>
          ))}
      {problem ? <p className="message message--warning">{problem}</p> : null}
      {change.error ? (
        <p role="alert" className="field-error">
          {change.error.message}
        </p>
      ) : null}
      {sending ? (
        <p role="status" className="truncate text-footnote text-text-muted">
          {t('Sending now')}: {sending.name} ·{' '}
          {formatPercent(sending.sent / Math.max(sending.size, 1))}
        </p>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        {rules.map((rule) => (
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
          <Disclosure
            title={
              <StateSign
                tone="warning"
                word={
                  status.limitBytes
                    ? t('{files} larger than the server accepts ({limit})', {
                        files: photos(tooLarge.length),
                        limit: formatBytes(status.limitBytes),
                      })
                    : t('{files} larger than the server accepts', {
                        files: photos(tooLarge.length),
                      })
                }
              />
            }
          >
            <ul className="space-y-1 break-words text-footnote">
              {tooLarge.slice(0, SHOWN).map(({ name, size }, index) => (
                <li key={index}>
                  {name}, {formatBytes(size)}
                </li>
              ))}
            </ul>
          </Disclosure>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn--secondary" onClick={onAdd}>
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
      {freeing ? <FreeSpaceDialog onClose={() => setFreeing(false)} /> : null}
    </>
  )
}

/** Without a server, nothing is backed up, and nothing can cost mobile data. */
function OnlyHere() {
  return (
    <>
      <EmptyState icon={<PhoneIcon />} title={t('Only on this phone')}>
        {isCloudPaused()
          ? t(
              'Your projects, ratings and edits stay on this phone. Choosing albums here does not turn on backup. Your existing backup resumes when you return to Cloud.'
            )
          : t(
              'You use Arciva without a server. Arciva sends nothing from this phone, and there is no backup: your ratings, projects and edits are only here.'
            )}
      </EmptyState>
      <PhoneAlbums />
      <EditsFileCard />
      <PhoneLeftovers />
    </>
  )
}

/** What the app does with the photos of this phone. */
export default function ThisPhone() {
  const { compact } = useCompactLayout()
  const { data, error, refetch } = useBackup()
  const libraryOpen = useLibraryOpen()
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
          ) : !canDo('server') ? (
            <OnlyHere />
          ) : data ? (
            <>
              {data.rules ? <Rules status={data} /> : <SimpleBackup data={data} />}
              <MobileDataCard />
              <PhoneLeftovers />
              <SortOutLink />
              {libraryOpen ? <OtherLogin /> : null}
            </>
          ) : error ? (
            <LoadFailed onRetry={refetch}>{error.message}</LoadFailed>
          ) : (
            <Loading>{t('Loading the backup…')}</Loading>
          )}
        </div>
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
