import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  HELPERS_KEY,
  letServerHelp,
  tryWorkAgain,
  type DevicesOverview,
  type Work,
} from '../../shared/api/helpers'
import { KINDS, pieces, timeLeft } from './words'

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
  return (
    <li className="space-y-2 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-body font-semibold">{name}</h3>
        <p className="text-footnote tabular-nums text-text-muted">
          {left
            ? `${pieces(left, work.kind)} left${work.seconds_left ? `, ${timeLeft(work.seconds_left)}` : ''}`
            : 'Nothing to do'}
        </p>
      </div>
      {left ? (
        <progress
          aria-label={name}
          className="ai-progress block h-1.5 w-full"
          max={all}
          value={work.done_today}
        />
      ) : null}
      {work.done_today ? (
        <p className="field-hint tabular-nums">
          {pieces(work.done_today, work.kind)} done today
          {helped
            ? `, ${(work.done_today - work.done_today_here).toLocaleString('en')} by helpers and ${work.done_today_here.toLocaleString('en')} by the server`
            : ''}
        </p>
      ) : null}
      {work.failed ? (
        <div className="message message--warning flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 basis-52 break-words">
            {pieces(work.failed, work.kind)} could not be done
            {work.failed_photos.length
              ? `: ${work.failed_photos.map((photo) => photo.name).join(', ')}${others ? ` and ${others} more` : ''}`
              : ''}
            . The photos themselves are safe.
          </p>
          <button
            type="button"
            className="btn btn--secondary btn--compact"
            disabled={again.isPending}
            onClick={() => again.mutate()}
          >
            Try again
          </button>
        </div>
      ) : null}
      {again.error ? (
        <p role="alert" className="field-error">
          {again.error.message}
        </p>
      ) : null}
    </li>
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
      <h2 className="text-title2">Work</h2>
      <ul className="divide-y divide-border rounded-card border border-border bg-surface">
        {data.work.map((work) => (
          <WorkRow key={work.kind} work={work} helped={data.helpers.length > 0} />
        ))}
        {data.helpers.length ? (
          <li>
            <label className="flex min-h-control cursor-pointer items-center justify-between gap-4 p-4 text-body">
              <span>
                The server works as well while others help
                <span className="field-hint block">
                  Off keeps it fast for looking at photos. It always takes over when no other
                  computer is ready.
                </span>
              </span>
              <input
                type="checkbox"
                role="switch"
                className="switch"
                disabled={help.isPending}
                checked={help.isPending ? help.variables : data.server_helps}
                onChange={(event) => help.mutate(event.target.checked)}
              />
            </label>
          </li>
        ) : null}
      </ul>
      {help.error ? (
        <p role="alert" className="field-error">
          {help.error.message}
        </p>
      ) : null}
    </section>
  )
}
