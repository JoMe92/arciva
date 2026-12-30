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
import { hasPlugin, isApple } from '../shared/native'
import Disclosure from './Disclosure'
import FreeSpaceDialog from './FreeSpaceDialog'
import List, { ListItem } from './List'
import Section from './Section'
import StateSign from './StateSign'
import SwitchRow from './SwitchRow'
import { formatNumber, formatPercent } from '../shared/format'
import { count, fromServer, t } from '../shared/i18n'
import { countPhotos as photos } from '../shared/countPhotos'
import LoadFailed from './LoadFailed'
import Loading from './Loading'

function backupProblem({ permitted, problem, rules }: BackupStatus) {
  if (permitted === false || rules?.some((rule) => rule.waitsFor === 'permission'))
    return problems()['not-permitted']
  return problem ? (problems()[problem] ?? fromServer(problem)) : null
}

// The app also finishes files that the user deliberately deleted in Arciva.
const nothingWaiting = (total: number) =>
  count(
    total,
    'No upload pending for the selected file.',
    'No uploads pending for the {n} selected files.'
  )

function ruleSummary(data: BackupStatus): { status?: string; warning?: string } {
  const { rules = [], photos: all, done } = data
  if (!data.enabled) return { status: t('The backup is off.') }
  if (data.counting) return { status: t('Checking the backup…') }

  // The totals include the rules and can also include files picked by hand.
  const failed = Math.max(
    data.failed?.length ?? 0,
    rules.reduce((sum, rule) => sum + (rule.failed?.length ?? 0), 0)
  )
  const large = data.tooLarge?.length ?? 0
  const waiting = Math.max(
    rules.reduce((sum, rule) => sum + rule.waiting, 0),
    all != null && done != null && data.failed && data.tooLarge ? all - done - failed - large : 0
  )
  const warning = [
    backupProblem(data),
    failed &&
      count(failed, '{n} file could not be backed up.', '{n} files could not be backed up.'),
    large &&
      count(
        large,
        '{n} file is too large for the server.',
        '{n} files are too large for the server.'
      ),
  ]
    .filter(Boolean)
    .join(' ')
  if (waiting > 0)
    return { warning, status: count(waiting, '{n} file waiting.', '{n} files waiting.') }
  if (warning) return { warning }
  if (!rules.length && data.account === undefined)
    return { status: t('Update the app to see and change the rules of the backup here.') }
  if (data.running || data.sending) return { status: t('Backing up now.') }

  const selected = rules.reduce((sum, rule) => sum + rule.photos, 0)
  const finished = rules.every(
    (rule) =>
      rule.waiting === 0 && !rule.waitsFor && rule.failed?.length === 0 && rule.done === rule.photos
  )
  if (
    data.permitted &&
    rules.length &&
    finished &&
    data.failed &&
    all != null &&
    done === all &&
    selected <= all
  )
    return { status: all ? nothingWaiting(all) : t('No files match the backup rules.') }
  return { status: t('The backup status is unavailable.') }
}

/** The backup of the phone. Only the app for phones has it. */
export default function BackupSettings({
  exitLink,
}: {
  exitLink?: React.AnchorHTMLAttributes<HTMLAnchorElement>
}) {
  const { data, error, refetch } = useBackup()
  if (!hasPlugin('ArcivaBackup')) return null
  const failure = error ? (
    <LoadFailed onRetry={refetch}>{t('Could not load the backup status.')}</LoadFailed>
  ) : null
  if (!data) return failure ?? <Loading>{t('Loading the backup…')}</Loading>
  // An app without rules has only these settings, such as the one for iPhone.
  if (!data.rules) return failure ?? <SimpleBackup data={data} />
  const { status, warning } = ruleSummary(data)
  return (
    <Section title={t('Backup of this phone')}>
      {failure ?? (
        <>
          {warning ? (
            <p role="alert" className="message message--warning">
              {warning}
            </p>
          ) : null}
          {status ? (
            <p role="status" className="text-body">
              {status}
            </p>
          ) : null}
        </>
      )}
      <Link to="/this-phone" {...exitLink} className="btn btn--secondary aria-disabled:opacity-50">
        {t('Open “This phone”')}
      </Link>
    </Section>
  )
}

function simpleSummary(data: BackupStatus) {
  const { photos: all, done, failed, running } = data
  if (!data.enabled || data.permitted === false) return null
  if (!data.permitted || all == null || done == null || !failed)
    return t('The backup status is unavailable.')
  const waiting = all - done - failed.length
  if (waiting < 0) return t('The backup status is unavailable.')
  if (!waiting) {
    if (failed.length || data.problem) return null
    if (running || data.sending) return t('Backing up now.')
    return all ? nothingWaiting(all) : t('There are no photos in the chosen albums.')
  }
  const progress = { done: formatNumber(done), all: photos(all) }
  return running
    ? t('{done} of {all} backed up. Backing up now.', progress)
    : t('{done} of {all} backed up. {waiting} waiting.', {
        ...progress,
        waiting: formatNumber(waiting),
      })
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
  const status = simpleSummary(data)
  const problem = data.enabled && backupProblem(data)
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
          {problem ? (
            <p role="alert" className="message message--warning">
              {problem}
            </p>
          ) : null}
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
