import { useMutation, useQueryClient } from '@tanstack/react-query'
import List, { ListItem, ListRow } from '../../components/List'
import {
  HELPERS_KEY,
  letServerHelp,
  tryWorkAgain,
  type DevicesOverview,
  type Work,
} from '../../shared/api/helpers'
import SwitchRow from '../../components/SwitchRow'
import { KINDS, pieces } from './words'
import { t } from '../../shared/i18n'
import { formatNumber, timeLeft } from '../../shared/format'

function WorkRow({ work, helped }: { work: Work; helped: boolean }) {
  const queryClient = useQueryClient()
  const again = useMutation({
    mutationFn: () => tryWorkAgain(work.kind),
    onSettled: () => queryClient.invalidateQueries({ queryKey: HELPERS_KEY }),
  })
  const left = work.waiting + work.in_work
  const all = left + work.done_today
  const { name } = KINDS[work.kind]
  const others = work.failed - work.failed_photos.length
  const more = left || work.done_today || work.failed || again.error
  return (
    <ListRow
      title={name}
      detail={
        <span className="tabular-nums">
          {left
            ? [
                t('{value} left', { value: pieces(left, work.kind) }),
                work.seconds_left && timeLeft(work.seconds_left),
              ]
                .filter(Boolean)
                .join(', ')
            : t('Nothing to do')}
        </span>
      }
    >
      {more ? (
        <div className="space-y-2">
          {left ? <progress aria-label={name} max={all} value={work.done_today} /> : null}
          {work.done_today ? (
            <p className="field-hint tabular-nums">
              {helped
                ? t('{value} done today, {value2} by helpers and {done_today_here} by the server', {
                    value: pieces(work.done_today, work.kind),
                    value2: formatNumber(work.done_today - work.done_today_here),
                    done_today_here: formatNumber(work.done_today_here),
                  })
                : t('{value} done today', { value: pieces(work.done_today, work.kind) })}
            </p>
          ) : null}
          {work.failed ? (
            <div className="message message--warning flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 flex-1 basis-52 break-words">
                {work.failed_photos.length
                  ? others
                    ? t(
                        '{value} could not be done: {value2} and {others} more. The photos themselves are safe.',
                        {
                          value: pieces(work.failed, work.kind),
                          value2: work.failed_photos.map((photo) => photo.name).join(', '),
                          others: formatNumber(others),
                        }
                      )
                    : t('{value} could not be done: {value2}. The photos themselves are safe.', {
                        value: pieces(work.failed, work.kind),
                        value2: work.failed_photos.map((photo) => photo.name).join(', '),
                      })
                  : t('{value} could not be done. The photos themselves are safe.', {
                      value: pieces(work.failed, work.kind),
                    })}
              </p>
              <button
                type="button"
                className="btn btn--secondary btn--compact"
                disabled={again.isPending}
                onClick={() => again.mutate()}
              >
                {t('Try again')}
              </button>
            </div>
          ) : null}
          {again.error ? (
            <p role="alert" className="field-error">
              {again.error.message}
            </p>
          ) : null}
        </div>
      ) : null}
    </ListRow>
  )
}

/** What there is to do, whoever does it. */
export default function WorkList({ data }: { data: DevicesOverview }) {
  const queryClient = useQueryClient()
  const help = useMutation({
    mutationFn: letServerHelp,
    onSettled: () => queryClient.invalidateQueries({ queryKey: HELPERS_KEY }),
  })
  return (
    <section className="space-y-3">
      <h2 className="text-title2">{t('Work')}</h2>
      <List>
        {data.work.map((work) => (
          <WorkRow key={work.kind} work={work} helped={data.helpers.length > 0} />
        ))}
        {data.helpers.length ? (
          <ListItem>
            <SwitchRow
              label={t('The server works as well while others help')}
              hint={t(
                'Off keeps it fast for looking at photos. It always takes over when no other computer is ready.'
              )}
              checked={help.isPending ? help.variables : data.server_helps}
              disabled={help.isPending}
              onChange={(on) => help.mutate(on)}
              error={help.error?.message}
            />
          </ListItem>
        ) : null}
      </List>
    </section>
  )
}
