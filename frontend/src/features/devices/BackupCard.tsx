import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BACKUP_KEY, backUpNow, fetchBackup, type Backup } from '../../shared/api/backup'
import { formatBytes } from '../../shared/formatBytes'
import { formatTime } from '../auth/formatTime'
import StateSign from './StateSign'
import { photos, type Tone } from './words'

function signOf(backup: Backup): { word: string; tone: Tone } {
  if (backup.running) return { word: 'Running', tone: 'good' }
  if (backup.problem) return { word: 'Did not work', tone: 'warning' }
  if (backup.late) return { word: 'Too old', tone: 'warning' }
  if (!backup.interval_hours) return { word: 'Turned off', tone: 'quiet' }
  return backup.made_at
    ? { word: 'Up to date', tone: 'good' }
    : { word: 'Starts soon', tone: 'quiet' }
}

function rhythm(hours: number) {
  if (!hours) return 'Backups are turned off in the settings of the server (BACKUP_INTERVAL_HOURS).'
  if (hours === 1) return 'A new one is made every hour.'
  return hours === 24 ? 'A new one is made every night.' : `A new one is made every ${hours} hours.`
}

/** Whether another computer could take over, and what would be lost. */
export default function BackupCard() {
  const queryClient = useQueryClient()
  const { data, error } = useQuery({
    queryKey: BACKUP_KEY,
    queryFn: fetchBackup,
    refetchInterval: (query) => (query.state.data?.running ? 3_000 : 30_000),
  })
  const now = useMutation({
    mutationFn: backUpNow,
    onSuccess: (backup) => queryClient.setQueryData(BACKUP_KEY, backup),
  })
  return (
    <section className="space-y-3">
      <h2 className="text-title2">Backup</h2>
      {data ? (
        <div className="space-y-3 rounded-card border border-border bg-surface p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <StateSign {...signOf(data)} />
              <p className="text-body font-semibold">
                {data.made_at ? `Last one: ${formatTime(data.made_at)}` : 'There is no backup yet'}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={data.running || now.isPending}
              onClick={() => now.mutate()}
            >
              Back up now
            </button>
          </div>
          {data.problem ? (
            <p role="alert" className="message message--warning">
              The last attempt did not work. {data.problem}
              {data.made_at ? ' The earlier backups are still there.' : ''}
            </p>
          ) : null}
          {data.same_disk ? (
            <p className="message message--warning">
              The backups are on the same disk as Arciva. If it breaks, they are lost as well.
              Choose a folder on another drive with BACKUP_DIR.
            </p>
          ) : null}
          {data.made_at ? (
            <p className="field-hint">
              Projects, ratings, edits and accounts for {photos(data.photos ?? 0)},{' '}
              {formatBytes(data.size ?? 0)}. {rhythm(data.interval_hours)} With it, another computer
              can take over. The photos themselves are not in it.
            </p>
          ) : (
            <p className="field-hint">
              It has projects, ratings, edits and accounts. {rhythm(data.interval_hours)}
            </p>
          )}
          {data.folder ? (
            <p className="break-all font-mono text-[13px] text-text-muted">{data.folder}</p>
          ) : null}
        </div>
      ) : (
        <p role={error ? 'alert' : 'status'} className={error ? 'field-error' : 'field-hint'}>
          {error ? `Could not load the backup. ${error.message}` : 'Loading…'}
        </p>
      )}
      {now.error ? (
        <p role="alert" className="field-error">
          {now.error.message}
        </p>
      ) : null}
    </section>
  )
}
