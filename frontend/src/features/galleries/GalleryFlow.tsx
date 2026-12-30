import { Link } from 'react-router-dom'
import { CheckIcon } from '../workspace/components/icons'
import type { GalleryDetail } from '../../shared/api/galleries'
import { formatDate } from '../../shared/format'
import { count, t } from '../../shared/i18n'
import { hasEnded } from './GalleryState'
import { onlyHere } from './reach'

type Step = { key: string; name: string; done: boolean; detail?: string }

const time = (iso: string) => new Date(iso).getTime()

/** How far the gallery is. Without a selection, it ends with the visitors. */
export function flowOf(gallery: GalleryDetail) {
  const { delivery, selection_sent_at: sentAt } = gallery
  const reachable =
    gallery.status !== 'rendering' &&
    !onlyHere(gallery) &&
    (!gallery.on_host || Boolean(gallery.link && gallery.published))
  const selects = Boolean(gallery.selection || gallery.chosen || sentAt)
  // Somebody else may have sent a selection after the delivery.
  const answered = Boolean(delivery && (!sentAt || time(delivery.created_at) >= time(sentAt)))
  const delivered = Boolean(answered && delivery?.ready && !onlyHere(delivery))
  const steps: Step[] = [
    {
      key: 'shared',
      name: t('Shared'),
      done: reachable,
      detail: reachable
        ? undefined
        : onlyHere(gallery)
          ? t('only on this computer')
          : t('in preparation'),
    },
    {
      key: 'opened',
      name: t('Opened'),
      done:
        gallery.views > 0 || Boolean(sentAt) || gallery.visitors.some(({ earlier }) => !earlier),
      detail: gallery.last_viewed_at
        ? t('last on {day}', { day: formatDate(gallery.last_viewed_at) })
        : undefined,
    },
    ...(selects
      ? [
          {
            key: 'selected',
            name: t('Selection received'),
            done: Boolean(sentAt),
            detail: sentAt
              ? formatDate(sentAt)
              : gallery.chosen
                ? t('{chosen} selected so far', { chosen: gallery.chosen })
                : undefined,
          },
          {
            key: 'delivered',
            name: t('Finished photos delivered'),
            done: delivered,
            detail: !answered
              ? undefined
              : delivered
                ? formatDate(delivery!.created_at)
                : onlyHere(delivery!)
                  ? t('only on this computer')
                  : t('in preparation'),
          },
        ]
      : []),
  ]
  /** The user has to do something now that is not about the link. */
  const waiting = Boolean(sentAt) && !answered
  return { steps, reachable, waiting, answered, delivered }
}

/** What has happened with a gallery, and what comes next. */
export function GalleryFlow({
  gallery,
  onUse,
  onDeliver,
}: {
  gallery: GalleryDetail
  /** Looks at the selection, and takes it over. */
  onUse: () => void
  /** Shares the finished photos of the selection. */
  onDeliver: () => void
}) {
  const { steps, reachable, waiting, answered, delivered } = flowOf(gallery)
  const current = steps.find(({ done }) => !done)?.key
  const next = waiting
    ? t('Next: take the selection over, edit the photos, and deliver them.')
    : answered
      ? delivered
        ? null
        : t('Next: make sure that visitors can open the finished photos.')
      : hasEnded(gallery) || !reachable
        ? null
        : current === 'opened'
          ? t('Next: send the link to your visitors.')
          : current === 'selected'
            ? t('Next: your visitors send their selection. You do not have to do anything.')
            : null
  return (
    <section aria-label={t('Progress of the gallery')} className="@container space-y-3">
      <ol
        className={`grid gap-x-4 gap-y-2 ${steps.length > 2 ? '@min-[40rem]:grid-cols-4' : '@min-[40rem]:max-w-md @min-[40rem]:grid-cols-2'}`}
      >
        {steps.map(({ key, name, done, detail }, index) => (
          <li
            key={key}
            aria-current={key === current ? 'step' : undefined}
            className="flex items-start gap-2 text-body"
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-caption tabular-nums ${
                done
                  ? 'border-primary bg-primary text-primary-contrast'
                  : key === current
                    ? 'border-primary font-semibold text-text'
                    : 'border-border text-text-muted'
              }`}
            >
              {done ? <CheckIcon className="h-4 w-4" /> : index + 1}
            </span>
            <span className="min-w-0">
              <span
                className={`block ${done || key === current ? 'font-semibold' : 'text-text-muted'}`}
              >
                {name}
                <span className="sr-only">{done ? `, ${t('done')}` : `, ${t('open')}`}</span>
              </span>
              {detail ? <span className="block text-caption text-text-muted">{detail}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      {next ? <p className="text-body">{next}</p> : null}
      {waiting ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onUse} className="btn btn--primary">
            {gallery.project_id
              ? t('Take the selection into the project…')
              : t('Use the selection…')}
          </button>
          {gallery.chosen ? (
            <button type="button" onClick={onDeliver} className="btn btn--secondary">
              {t('Deliver finished photos…')}
            </button>
          ) : null}
        </div>
      ) : answered ? (
        <div className="flex flex-wrap gap-2">
          <Link to={`/galleries/${gallery.delivery!.id}`} className="btn btn--secondary">
            {t('Open the finished photos')}
          </Link>
          <button type="button" onClick={onUse} className="btn btn--secondary">
            {t('Use the selection…')}
          </button>
        </div>
      ) : null}
      {gallery.selection_sent_at && gallery.still_choosing ? (
        <p className="field-hint">
          {count(
            gallery.still_choosing,
            '{n} visitor is still choosing.',
            '{n} visitors are still choosing.'
          )}
        </p>
      ) : null}
    </section>
  )
}
