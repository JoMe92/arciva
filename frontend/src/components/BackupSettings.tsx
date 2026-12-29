import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  allowBackup,
  BACKUP_KEY,
  changeBackup,
  runBackup,
  type BackupChange,
  type BackupStatus,
} from '../shared/backup'
import { Link } from 'react-router-dom'
import { problems } from '../features/phone/problems'
import { useBackup } from '../features/phone/useBackup'
import { isApple } from '../shared/native'
import Disclosure from './Disclosure'
import FreeSpaceDialog from './FreeSpaceDialog'
import List, { ListItem } from './List'
import Section from './Section'
import StateSign from './StateSign'
import SwitchRow from './SwitchRow'
import { formatPercent } from '../shared/format'
import { t } from '../shared/i18n'
import { countPhotos as photos } from '../shared/countPhotos'
import LoadFailed from './LoadFailed'

function summary({ enabled, photos: all = 0, done = 0, failed = [], running }: BackupStatus) {
  const waiting = all - done - failed.length
  if (!enabled) return null
  if (!all) return t('There are no photos in the chosen albums.')
  if (!waiting) return failed.length ? null : t('{all} backed up.', { all: photos(all) })
  return running
    ? t('{done} of {all} backed up. Backing up now.', { done, all: photos(all) })
    : t('{done} of {all} backed up. {waiting} waiting.', { done, all: photos(all), waiting })
}

/** The backup of the phone. Only the app for phones has it. */
export default function BackupSettings({
  exitLink,
}: {
  exitLink?: React.AnchorHTMLAttributes<HTMLAnchorElement>
}) {
  const { data, error, refetch } = useBackup()
  if (!data) return error ? <LoadFailed onRetry={refetch}>{error.message}</LoadFailed> : null
  // An app without rules has only these settings, such as the one for iPhone.
  if (!data.rules) return <SimpleBackup data={data} />
  const waiting = data.rules.reduce((sum, rule) => sum + rule.waiting, 0)
  return (
    <Section title={t('Backup of this phone')}>
      <p className="text-body">
        {!data.enabled
          ? t('The backup is off.')
          : waiting
            ? t('{photos} waiting.', { photos: photos(waiting) })
            : t('Everything is backed up.')}
      </p>
      <Link to="/this-phone" {...exitLink} className="btn btn--secondary aria-disabled:opacity-50">
        {t('Open “This phone”')}
      </Link>
    </Section>
  )
}

/** The backup without rules: all chosen albums go into the library. */
export function SimpleBackup({ data }: { data: BackupStatus }) {
  const queryClient = useQueryClient()
  const [freeing, setFreeing] = useState(false)
  const save = {
    onSuccess: (status: BackupStatus) => queryClient.setQueryData(BACKUP_KEY, status),
  }
  const change = useMutation({
    mutationFn: async (wanted: BackupChange) => {
      if (wanted.enabled) {
        const status = await allowBackup()
        if (!status.permitted) throw new Error(problems()['not-permitted'])
      }
      return changeBackup(wanted)
    },
    ...save,
  })
  const run = useMutation({ mutationFn: () => runBackup(), ...save })

  const enabled = change.isPending ? (change.variables.enabled ?? data.enabled) : data.enabled
  const albums = data.albums ?? []
  const failed = data.failed ?? []
  const status = summary(data)
  const problem = enabled && data.problem ? (problems()[data.problem] ?? data.problem) : null
  const failure = change.error ?? run.error

  const choose = (id: string, chosen: boolean) =>
    change.mutate({
      albums: albums
        .filter((album) => (album.id === id ? chosen : album.chosen))
        .map((album) => album.id),
    })

  return (
    <Section
      title={t('Backup of this phone')}
      hint={
        <>
          {t(
            'They go to your library, also while the app is closed. Until then, you see them there with “On phone”. Photos you delete in Arciva stay on the phone and are not sent again.'
          )}
          {isApple()
            ? ` ${t('iOS decides how often this happens in the background. Open Arciva now and then to be sure.')}`
            : null}
        </>
      }
    >
      <SwitchRow
        label={t('Back up new photos and videos')}
        checked={enabled}
        disabled={change.isPending}
        onChange={(wanted) => change.mutate({ enabled: wanted })}
      />
      {data.othersBackup ? (
        <p className="message">
          {t(
            'Another account backs up this phone at the moment. If you turn on the backup for your account, theirs waits until they turn it on again.'
          )}
        </p>
      ) : null}
      {enabled ? (
        <>
          <SwitchRow
            label={t('Also with mobile data')}
            checked={data.mobileData ?? false}
            disabled={change.isPending}
            onChange={(mobileData) => change.mutate({ mobileData })}
          />
          {albums.length ? (
            <Section title={t('Albums')}>
              <List label={t('Albums')}>
                {albums.map(({ id, name, photos: count, chosen }) => (
                  <ListItem key={id}>
                    <SwitchRow
                      label={name}
                      hint={photos(count)}
                      checked={chosen}
                      disabled={change.isPending}
                      onChange={(wanted) => choose(id, wanted)}
                    />
                  </ListItem>
                ))}
              </List>
            </Section>
          ) : null}
          {status ? (
            <div role="status" className="space-y-1 text-body">
              <p>{status}</p>
              {data.sending ? (
                <p className="truncate text-caption text-text-muted">
                  {data.sending.name} ·{' '}
                  {formatPercent(data.sending.sent / Math.max(data.sending.size, 1))}
                </p>
              ) : null}
            </div>
          ) : null}
          {problem ? <p className="message message--warning">{problem}</p> : null}
          {failed.length ? (
            <Disclosure
              title={
                <StateSign
                  word={t('{value} could not be backed up', { value: photos(failed.length) })}
                  tone="warning"
                />
              }
            >
              <ul className="space-y-1 break-words text-footnote">
                {failed.slice(0, 20).map(({ name, reason }, index) => (
                  <li key={index}>
                    {name}: {reason}
                  </li>
                ))}
              </ul>
            </Disclosure>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn--secondary"
              disabled={data.running || run.isPending}
              onClick={() => run.mutate()}
            >
              {t('Back up now')}
            </button>
            {data.done ? (
              <button type="button" className="btn btn--secondary" onClick={() => setFreeing(true)}>
                {t('Free up space')}
              </button>
            ) : null}
          </div>
          {freeing ? <FreeSpaceDialog onClose={() => setFreeing(false)} /> : null}
        </>
      ) : null}
      {failure ? (
        <p role="alert" className="field-error">
          {failure.message}
        </p>
      ) : null}
    </Section>
  )
}
