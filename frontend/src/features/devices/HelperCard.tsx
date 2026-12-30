import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import Field from '../../components/Field'
import ModalShell from '../../components/modals/ModalShell'
import SwitchRow from '../../components/SwitchRow'
import { OverflowMenu } from '../../components/OverflowMenu'
import {
  changeHelper,
  HELPERS_KEY,
  removeHelper,
  wakeHelper,
  type Helper,
  type WorkKind,
} from '../../shared/api/helpers'
import { ComputerIcon } from './icons'
import StateSign from '../../components/StateSign'
import { explain, KINDS, photos, stateOf, systemName } from './words'
import TrashIcon from '../../shared/icons/TrashIcon'
import { fromServer, t } from '../../shared/i18n'

/** One computer that helps, with everything that can be changed about it. */
export default function HelperCard({
  helper,
  serverVersion,
}: {
  helper: Helper
  serverVersion: string
}) {
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<'rename' | 'remove' | null>(null)
  const refresh = () => queryClient.invalidateQueries({ queryKey: HELPERS_KEY })
  const change = useMutation({
    mutationFn: (wanted: Parameters<typeof changeHelper>[1]) => changeHelper(helper.id, wanted),
    onSettled: refresh,
  })
  const remove = useMutation({
    mutationFn: () => removeHelper(helper.id),
    onSuccess: () => setDialog(null),
    onSettled: refresh,
  })
  const wake = useMutation({ mutationFn: () => wakeHelper(helper.id), onSettled: refresh })
  const isAway = helper.state === 'away'
  const wanted = change.isPending ? change.variables : {}
  const paused = wanted.paused ?? helper.state === 'paused'
  const { word, tone } = stateOf(helper.state)
  const hint = explain(helper, serverVersion)
  const inWork = helper.work.reduce((sum, work) => sum + work.in_work, 0)
  const done = helper.work.reduce((sum, work) => sum + work.done_today, 0)
  const problem = helper.work.find((work) => work.problem)?.problem

  return (
    <li className="rounded-card border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        <ComputerIcon className="mt-0.5 h-6 w-6 shrink-0 text-text-muted" />
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-subhead">{helper.name}</h3>
          <p className="flex flex-wrap items-center gap-x-2 text-footnote text-text-muted">
            <StateSign word={word} tone={tone} />
            {[systemName(helper.system), helper.ip_address].filter(Boolean).join(' · ')}
          </p>
        </div>
        <OverflowMenu
          trigger="plain"
          label={t('Actions for {name}', { name: helper.name })}
          items={[
            { key: 'rename', label: t('Rename…'), onSelect: () => setDialog('rename') },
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
      <p className="mt-3 text-body tabular-nums">
        {inWork
          ? done
            ? t('{inWork} in work, {done} done today', {
                inWork: photos(inWork),
                done: photos(done),
              })
            : t('{inWork} in work, none done today', { inWork: photos(inWork) })
          : done
            ? t('{done} done today', { done: photos(done) })
            : t('Nothing done today')}
      </p>
      {hint ? <p className="field-hint mt-1">{hint}</p> : null}
      {isAway && helper.can_be_woken ? (
        <div className="mt-3">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={wake.isPending}
            onClick={() => wake.mutate()}
          >
            {t('Wake up')}
          </button>
          <p role="status" className="field-hint mt-1">
            {wake.isSuccess
              ? t('Sent. If it wakes, it appears here within a few minutes.')
              : wake.error?.message}
          </p>
        </div>
      ) : null}
      {problem ? (
        <p className="message message--warning mt-3 break-words">
          {t('Last failure: {problem}', { problem: fromServer(problem) })}
        </p>
      ) : null}
      <div className="mt-3 divide-y divide-border border-t border-border">
        {helper.work.map((work) => (
          <SwitchRow
            key={work.kind}
            label={KINDS[work.kind].name}
            checked={wanted.kinds?.[work.kind] ?? work.enabled}
            disabled={change.isPending}
            onChange={(enabled) =>
              change.mutate({ kinds: { [work.kind]: enabled } as Record<WorkKind, boolean> })
            }
          />
        ))}
        {helper.can_be_woken ? (
          <SwitchRow
            label={t('Wake it when there is much to do')}
            hint={t('From 20 photos on, if it sleeps. Its network card has to allow it.')}
            checked={wanted.wakes ?? helper.wakes}
            disabled={change.isPending}
            onChange={(wakes) => change.mutate({ wakes })}
          />
        ) : null}
        <SwitchRow
          label={t('Pause')}
          hint={t('It finishes what it has begun, and gets nothing new.')}
          checked={paused}
          disabled={change.isPending}
          onChange={(next) => change.mutate({ paused: next })}
        />
      </div>
      {change.error && dialog !== 'rename' ? (
        <p role="alert" className="field-error mt-2">
          {change.error.message}
        </p>
      ) : null}
      {dialog === 'rename' ? (
        <ModalShell
          title={t('Rename computer')}
          onClose={() => setDialog(null)}
          formId="rename-helper"
          primaryLabel={t('Rename')}
          primaryDisabled={change.isPending}
        >
          <form
            id="rename-helper"
            onSubmit={(event) => {
              event.preventDefault()
              const name = String(new FormData(event.currentTarget).get('name'))
              change.mutate({ name }, { onSuccess: () => setDialog(null) })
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
                  defaultValue={helper.name}
                />
              )}
            </Field>
            {change.error ? (
              <p role="alert" className="field-error">
                {change.error.message}
              </p>
            ) : null}
          </form>
        </ModalShell>
      ) : null}
      {dialog === 'remove' ? (
        <ModalShell
          title={t('Remove {name}?', { name: helper.name })}
          onClose={() => setDialog(null)}
          onPrimary={() => remove.mutate()}
          primaryLabel={t('Remove')}
          primaryDisabled={remove.isPending}
          danger
        >
          <p className="text-body">
            {t(
              'It cannot open photos of this server any more. What it has in work is done by another computer. No photo is lost, and you can connect it again with a new code.'
            )}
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
