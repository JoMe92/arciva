import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
import { OverflowMenu } from '../../components/OverflowMenu'
import {
  checkStorage,
  HOME_KEY,
  removeStorage,
  renameStorage,
  type StorageAgent,
} from '../../shared/api/homeStorage'
import { formatBytes } from '../../shared/formatBytes'
import { formatTime } from '../auth/formatTime'
import { useNow } from '../../shared/hooks/useNow'
import CompareWords from './CompareWords'
import { DriveIcon } from './icons'
import StateSign from './StateSign'
import { photos, STORAGE_STATES, systemName } from './words'

const TWO_DAYS_MS = 2 * 24 * 3600_000
const SHOWN_NAMES = 5

/** One storage at home, and what somebody has to do about it. */
export default function StorageCard({
  agent,
  onReplace,
}: {
  agent: StorageAgent
  onReplace: () => void
}) {
  const queryClient = useQueryClient()
  const now = useNow(60_000)
  const [dialog, setDialog] = useState<'rename' | 'remove' | 'words' | null>(null)
  const settled = {
    onSuccess: () => setDialog(null),
    onSettled: () => queryClient.invalidateQueries({ queryKey: HOME_KEY }),
  }
  const rename = useMutation({
    mutationFn: (name: string) => renameStorage(agent.id, name),
    ...settled,
  })
  const remove = useMutation({ mutationFn: () => removeStorage(agent.id), ...settled })
  const check = useMutation({ mutationFn: () => checkStorage(agent.id) })
  const { word, tone, hint } = STORAGE_STATES[agent.state]
  const isNew = agent.state === 'unconfirmed'
  const lateBackup =
    !isNew &&
    agent.last_backup_at !== null &&
    now - new Date(agent.last_backup_at).getTime() > TWO_DAYS_MS
  const names = agent.problems
    .slice(0, SHOWN_NAMES)
    .map(({ name, problem }) => `${name} (${problem})`)

  return (
    <li className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <DriveIcon className="mt-0.5 h-6 w-6 shrink-0 text-text-muted" />
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-subhead">{agent.name}</h3>
          <p className="flex flex-wrap items-center gap-x-2 text-footnote text-text-muted">
            <StateSign word={word} tone={tone} />
            {[agent.is_main ? null : 'Another copy', systemName(agent.system)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <OverflowMenu
          label={`More for ${agent.name}`}
          items={[
            { key: 'rename', label: 'Rename…', onSelect: () => setDialog('rename') },
            ...(isNew
              ? []
              : [{ key: 'check', label: 'Check all files', onSelect: () => check.mutate() }]),
            { key: 'replace', label: 'Replace…', onSelect: onReplace },
            {
              key: 'remove',
              label: 'Remove…',
              separated: true,
              onSelect: () => setDialog('remove'),
            },
          ]}
        />
      </div>
      {isNew ? (
        <button type="button" className="btn btn--primary mt-3" onClick={() => setDialog('words')}>
          Compare the words
        </button>
      ) : (
        <>
          <p className="mt-3 text-body tabular-nums">
            {photos(agent.stored)} at home, {formatBytes(agent.stored_bytes)}
            {agent.waiting ? ` · ${photos(agent.waiting)} on the way` : ''}
          </p>
          <p className="field-hint">
            {[
              agent.free_bytes !== null ? `${formatBytes(agent.free_bytes)} free there` : null,
              agent.last_backup_at
                ? `Last backup there: ${formatTime(agent.last_backup_at)}`
                : 'No backup there yet',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </>
      )}
      {hint ? <p className="field-hint mt-1">{hint}</p> : null}
      {agent.state === 'away' ? (
        <p className="field-hint mt-1">
          {agent.last_seen_at ? `Last seen ${formatTime(agent.last_seen_at)}. ` : ''}
          New photos wait on this server until it is back.
        </p>
      ) : null}
      {agent.must_agree ? (
        <p className="message message--warning mt-3">
          {photos(agent.must_agree)} were deleted, more than usual on one day. They stay at home
          until somebody runs <code>arciva storage agree</code> there.
        </p>
      ) : null}
      {names.length ? (
        <p role="alert" className="message message--danger mt-3 break-words">
          Not as they should be at home: {names.join(', ')}
          {agent.problems.length > SHOWN_NAMES ? ' and more' : ''}. Bring them back from a backup or
          snapshot of your NAS.
        </p>
      ) : null}
      {lateBackup ? (
        <p className="message message--warning mt-3">
          No new backup of this server has arrived at home for two days.
        </p>
      ) : null}
      {agent.limits && !isNew ? (
        <p className="field-hint mt-3">
          At home, this server may read {formatBytes(agent.limits.read_bytes_a_day)} and delete{' '}
          {photos(agent.limits.aside_a_day)} a day. This can only be changed there.
        </p>
      ) : null}
      {check.isSuccess ? (
        <p role="status" className="field-hint mt-2">
          All files are read again, one after the other. What is wrong appears here.
        </p>
      ) : check.error ? (
        <p role="alert" className="field-error mt-2">
          {check.error.message}
        </p>
      ) : null}
      {dialog === 'words' ? <CompareWords agent={agent} onClose={() => setDialog(null)} /> : null}
      {dialog === 'rename' ? (
        <ModalShell
          title="Rename storage"
          onClose={() => setDialog(null)}
          formId="rename-storage"
          primaryLabel="Rename"
          primaryDisabled={rename.isPending}
        >
          <form
            id="rename-storage"
            onSubmit={(event) => {
              event.preventDefault()
              rename.mutate(String(new FormData(event.currentTarget).get('name')))
            }}
          >
            <label className="field-label">
              Name
              <input
                name="name"
                required
                autoFocus
                maxLength={50}
                defaultValue={agent.name}
                className="field"
              />
            </label>
            {rename.error ? (
              <p role="alert" className="field-error">
                {rename.error.message}
              </p>
            ) : null}
          </form>
        </ModalShell>
      ) : null}
      {dialog === 'remove' ? (
        <ModalShell
          title={`Remove ${agent.name}?`}
          onClose={() => setDialog(null)}
          onPrimary={() => remove.mutate()}
          primaryLabel="Remove"
          primaryDisabled={remove.isPending}
          danger
        >
          <p className="text-body">
            It gets no more photos and backups of this server. All files at home stay there.
          </p>
          {remove.error ? (
            <p role="alert" className="field-error mt-2">
              {remove.error.message}
            </p>
          ) : null}
        </ModalShell>
      ) : null}
    </li>
  )
}
