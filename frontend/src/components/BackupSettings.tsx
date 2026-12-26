import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  allowBackup,
  BACKUP_KEY,
  changeBackup,
  fetchBackup,
  runBackup,
  type BackupChange,
  type BackupStatus,
} from '../shared/backup'
import { hasPlugin, isApple } from '../shared/native'
import FreeSpaceDialog from './FreeSpaceDialog'
import { formatPercent } from '../shared/format'
import { t } from '../shared/i18n'
import { countPhotos as photos } from '../shared/countPhotos'

const problems = (): Record<string, string> => ({
  'not-permitted': isApple()
    ? t(
        'Arciva may not see all photos of this device. Allow “Full Access” in the Settings, under Apps, Arciva, Photos.'
      )
    : t(
        'Arciva may not see all photos of this phone. Allow it in the settings of Android, under Apps, Arciva, Permissions.'
      ),
  'other-account': t(
    'The backup belongs to another account of this server. Turn it off and on again to use yours.'
  ),
  'signed-out': t('You were logged out. The backup goes on after the next login.'),
  'other-server': t(
    'Another device has the address of your server in this network. The backup waits for yours. If it was set up anew, choose it again on the login page.'
  ),
  'no-connection': t('The server does not answer. The backup tries it again later.'),
})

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
export default function BackupSettings() {
  const queryClient = useQueryClient()
  const [freeing, setFreeing] = useState(false)
  const { data, error } = useQuery({
    queryKey: BACKUP_KEY,
    queryFn: fetchBackup,
    enabled: hasPlugin('ArcivaBackup'),
    refetchInterval: ({ state }) => (state.data?.running ? 2_000 : 10_000),
  })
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
  const run = useMutation({ mutationFn: runBackup, ...save })
  if (!data) {
    return error ? (
      <p role="alert" className="field-error">
        {error.message}
      </p>
    ) : null
  }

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
    <section className="space-y-3 border-t border-border pt-5">
      <h3 className="text-[15px] font-semibold">{t('Backup of this phone')}</h3>
      <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
        {t('Back up new photos and videos')}
        <input
          type="checkbox"
          role="switch"
          className="switch"
          checked={enabled}
          disabled={change.isPending}
          onChange={(event) => change.mutate({ enabled: event.target.checked })}
        />
      </label>
      <p className="field-hint">
        {t(
          'They go to your library, also while the app is closed. Until then, you see them there with “On phone”. Photos you delete in Arciva stay on the phone and are not sent again.'
        )}
        {isApple()
          ? ` ${t('iOS decides how often this happens in the background. Open Arciva now and then to be sure.')}`
          : null}
      </p>
      {enabled ? (
        <>
          <label className="flex min-h-control max-w-sm items-center justify-between gap-3 text-body">
            {t('Also with mobile data')}
            <input
              type="checkbox"
              role="switch"
              className="switch"
              checked={data.mobileData}
              disabled={change.isPending}
              onChange={(event) => change.mutate({ mobileData: event.target.checked })}
            />
          </label>
          {albums.length ? (
            <fieldset disabled={change.isPending} className="max-w-sm">
              <legend className="field-label mb-1">{t('Albums')}</legend>
              {albums.map(({ id, name, photos: count, chosen }) => (
                <label key={id} className="flex min-h-control items-center gap-3 text-body">
                  <input
                    type="checkbox"
                    checked={chosen}
                    onChange={(event) => choose(id, event.target.checked)}
                    className="h-4 w-4 shrink-0 accent-primary"
                  />
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  <span className="text-caption text-text-muted">{count}</span>
                </label>
              ))}
            </fieldset>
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
            <details className="message message--warning">
              <summary>
                {t('{value} could not be backed up', { value: photos(failed.length) })}
              </summary>
              <ul className="mt-2 space-y-1 break-words">
                {failed.slice(0, 20).map(({ name, reason }, index) => (
                  <li key={index}>
                    {name}: {reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          <button
            type="button"
            className="btn btn--secondary"
            disabled={data.running || run.isPending}
            onClick={() => run.mutate()}
          >
            {t('Back up now')}
          </button>{' '}
          {data.done ? (
            <button type="button" className="btn btn--secondary" onClick={() => setFreeing(true)}>
              {t('Free up space')}
            </button>
          ) : null}
          {freeing ? <FreeSpaceDialog onClose={() => setFreeing(false)} /> : null}
        </>
      ) : null}
      {failure ? (
        <p role="alert" className="field-error">
          {failure.message}
        </p>
      ) : null}
    </section>
  )
}
