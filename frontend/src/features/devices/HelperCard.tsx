import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import ModalShell from '../../components/modals/ModalShell'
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
import StateSign from './StateSign'
import { explain, KINDS, photos, stateOf, systemName } from './words'
import TrashIcon from '../../shared/icons/TrashIcon'
import { fromServer, rich, t } from '../../shared/i18n'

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
          label={t('Actions for {name}', { name: helper.name })}
          items={[
            { key: 'rename', label: t('Rename…'), onSelect: () => setDialog('rename') },
            {
              key: 'remove',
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
          <label
            key={work.kind}
            className="flex min-h-control cursor-pointer items-center justify-between gap-4 py-2 text-body"
          >
            <span>{KINDS[work.kind].name}</span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              disabled={change.isPending}
              checked={wanted.kinds?.[work.kind] ?? work.enabled}
              onChange={(event) =>
                change.mutate({
                  kinds: { [work.kind]: event.target.checked } as Record<WorkKind, boolean>,
                })
              }
            />
          </label>
        ))}
        {helper.can_be_woken ? (
          <label className="flex min-h-control cursor-pointer items-center justify-between gap-4 py-2 text-body">
            <span>
              {rich(
                'Wake it when there is much to do<0>From 20 photos on, if it sleeps. Its network card has to allow it.</0>',
                [<span className="field-hint block" />]
              )}
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              disabled={change.isPending}
              checked={wanted.wakes ?? helper.wakes}
              onChange={(event) => change.mutate({ wakes: event.target.checked })}
            />
          </label>
        ) : null}
        <label className="flex min-h-control cursor-pointer items-center justify-between gap-4 py-2 text-body">
          <span>
            {rich('Pause<0>It finishes what it has begun, and gets nothing new.</0>', [
              <span className="field-hint block" />,
            ])}
          </span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            disabled={change.isPending}
            checked={paused}
            onChange={(event) => change.mutate({ paused: event.target.checked })}
          />
        </label>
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
            <label className="field-label">
              {t('Name')}
              <input
                name="name"
                required
                autoFocus
                maxLength={50}
                defaultValue={helper.name}
                className="field"
              />
            </label>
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
