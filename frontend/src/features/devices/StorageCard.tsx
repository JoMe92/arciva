import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Field from '../../components/Field'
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
import StateSign from '../../components/StateSign'
import { photos, STORAGE_STATES, systemName } from './words'
import TrashIcon from '../../shared/icons/TrashIcon'
import { rich, t } from '../../shared/i18n'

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
            {[agent.is_main ? null : t('Another copy'), systemName(agent.system)]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <OverflowMenu
          trigger="plain"
          label={t('Actions for {name}', { name: agent.name })}
          items={[
            { key: 'rename', label: t('Rename…'), onSelect: () => setDialog('rename') },
            ...(isNew
              ? []
              : [{ key: 'check', label: t('Check all files'), onSelect: () => check.mutate() }]),
            { key: 'replace', label: t('Replace…'), onSelect: onReplace },
            {
              key: 'remove',
              danger: true,
              label: t('Remove…'),
              separated: true,
              icon: <TrashIcon className="h-5 w-5" />,
              onSelect: () => setDialog('remove'),
            },
          ]}
        />
      </div>
      {isNew ? (
        <button type="button" className="btn btn--secondary mt-3" onClick={() => setDialog('words')}>
          {t('Compare the words')}
        </button>
      ) : (
        <>
          <p className="mt-3 text-body tabular-nums">
            {agent.waiting
              ? t('{value} at home, {value2} · {value3} on the way', {
                  value: photos(agent.stored),
                  value2: formatBytes(agent.stored_bytes),
                  value3: photos(agent.waiting),
                })
              : t('{value} at home, {value2}', {
                  value: photos(agent.stored),
                  value2: formatBytes(agent.stored_bytes),
                })}
          </p>
          <p className="field-hint">
            {[
              agent.free_bytes !== null
                ? t('{value} free there', { value: formatBytes(agent.free_bytes) })
                : null,
              agent.last_backup_at
                ? t('Last backup there: {value}', { value: formatTime(agent.last_backup_at) })
                : t('No backup there yet'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </>
      )}
      {hint ? <p className="field-hint mt-1">{hint}</p> : null}
      {agent.state === 'away' ? (
        <p className="field-hint mt-1">
          {agent.last_seen_at
            ? t('Last seen {value}. New photos wait on this server until it is back.', {
                value: formatTime(agent.last_seen_at),
              })
            : t('New photos wait on this server until it is back.')}
        </p>
      ) : null}
      {agent.must_agree ? (
        <p className="message message--warning mt-3">
          {rich(
            '{value} were deleted, more than usual on one day. They stay at home until somebody runs <0>arciva storage agree</0> there.',
            [<code />],
            { value: photos(agent.must_agree) }
          )}
        </p>
      ) : null}
      {names.length ? (
        <p role="alert" className="message message--danger mt-3 break-words">
          {agent.problems.length > SHOWN_NAMES
            ? t(
                'Not as they should be at home: {names} and more. Bring them back from a backup or snapshot of your NAS.',
                { names: names.join(', ') }
              )
            : t(
                'Not as they should be at home: {names}. Bring them back from a backup or snapshot of your NAS.',
                { names: names.join(', ') }
              )}
        </p>
      ) : null}
      {lateBackup ? (
        <p className="message message--warning mt-3">
          {t('No new backup of this server has arrived at home for two days.')}
        </p>
      ) : null}
      {agent.limits && !isNew ? (
        <p className="field-hint mt-3">
          {t(
            'At home, this server may read {value} and delete {value2} a day. This can only be changed there.',
            {
              value: formatBytes(agent.limits.read_bytes_a_day),
              value2: photos(agent.limits.aside_a_day),
            }
          )}
        </p>
      ) : null}
      {check.isSuccess ? (
        <p role="status" className="field-hint mt-2">
          {t('All files are read again, one after the other. What is wrong appears here.')}
        </p>
      ) : check.error ? (
        <p role="alert" className="field-error mt-2">
          {check.error.message}
        </p>
      ) : null}
      {dialog === 'words' ? <CompareWords agent={agent} onClose={() => setDialog(null)} /> : null}
      {dialog === 'rename' ? (
        <ModalShell
          title={t('Rename storage')}
          onClose={() => setDialog(null)}
          formId="rename-storage"
          primaryLabel={t('Rename')}
          primaryDisabled={rename.isPending}
        >
          <form
            id="rename-storage"
            onSubmit={(event) => {
              event.preventDefault()
              rename.mutate(String(new FormData(event.currentTarget).get('name')))
            }}
          >
            <Field label={t('Name')}>
              {(field) => (
                <input
                  {...field}
                  name="name"
                  required
                  autoFocus
                  maxLength={50}
                  defaultValue={agent.name}
                />
              )}
            </Field>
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
          title={t('Remove {name}?', { name: agent.name })}
          onClose={() => setDialog(null)}
          onPrimary={() => remove.mutate()}
          primaryLabel={t('Remove')}
          primaryDisabled={remove.isPending}
          danger
        >
          <p className="text-body">
            {t('It gets no more photos and backups of this server. All files at home stay there.')}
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
