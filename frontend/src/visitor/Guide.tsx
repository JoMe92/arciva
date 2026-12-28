import type { ReactNode } from 'react'
import { CloseIcon } from '../features/workspace/components/icons'
import { count, rich, t } from '../shared/i18n'
import { formatDate } from '../shared/format'
import { canDownload, type Gallery } from './api'

/** What the owner expects of a visitor, most important first. Null: only to look. */
export type Purpose = 'selection' | 'feedback' | 'downloads' | null

export const purposeOf = (gallery: Gallery): Purpose =>
  gallery.selection
    ? 'selection'
    : gallery.comments_allowed || gallery.stars
      ? 'feedback'
      : canDownload(gallery)
        ? 'downloads'
        : null

export const sendLabel = (sender?: string) =>
  sender ? t('Send selection to {sender}', { sender }) : t('Send selection to the photographer')

/** What can be done with an open photo. */
function openPhoto({ comments_allowed, stars }: Gallery): string | null {
  if (comments_allowed && stars)
    return t('Open a photo to give it stars, write a wish or mark a place.')
  if (comments_allowed) return t('Open a photo to write a wish or mark a place.')
  return stars ? t('Open a photo to give it stars.') : null
}

/** Says in a few steps what to do here. */
export function Guide({ gallery, onClose }: { gallery: Gallery; onClose: () => void }) {
  const { sender, selection_limit: limit } = gallery
  const purpose = purposeOf(gallery)
  const steps: ReactNode[] = []
  let title = ''
  if (purpose === 'selection') {
    title = t('How to select')
    steps.push(
      [
        t('Tap the circle on each photo that you like.'),
        limit ? count(limit, '{n} photo is agreed.', '{n} photos are agreed.') : null,
      ]
        .filter(Boolean)
        .join(' '),
      openPhoto(gallery),
      rich('Tap <0>{button}</0> at the bottom.', [<strong />], { button: sendLabel(sender) })
    )
  } else if (purpose === 'feedback') {
    title = t('How to give feedback')
    steps.push(
      openPhoto(gallery),
      sender
        ? t('Everything arrives at {sender} at once. You do not have to send anything.', { sender })
        : t('Everything arrives at once. You do not have to send anything.')
    )
  } else title = t('Your photos are ready')
  return (
    <section
      aria-labelledby="guide-title"
      className="mx-auto mb-4 max-w-xl rounded-card border border-border bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 id="guide-title" className="text-headline">
          {title}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Close {title}', { title })}
          title={t('Close')}
          className="btn btn--plain -mr-2 -mt-2 w-control px-0"
        >
          <CloseIcon className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      {steps.length ? (
        <ol className="list-decimal space-y-1 pl-5 text-body">
          {steps.filter(Boolean).map((step, index) => (
            <li key={index}>{step}</li>
          ))}
        </ol>
      ) : null}
      {canDownload(gallery) ? (
        <p className={`text-body ${steps.length ? 'mt-3' : ''}`}>
          {purpose === 'downloads'
            ? t('Download all at once, or select only some of them.')
            : t('You can also download the photos, above. That sends nothing.')}
          {gallery.ends_at
            ? ` ${t('Available until {date}.', { date: formatDate(gallery.ends_at) })}`
            : null}
        </p>
      ) : null}
    </section>
  )
}

/** Without the link in it, because that is a secret. */
const key = (purpose: Purpose) => `arciva-visitor-knows-${purpose}`

export function wasClosed(purpose: Purpose): boolean {
  try {
    return localStorage.getItem(key(purpose)) !== null
  } catch {
    return false
  }
}

export function rememberClosed(purpose: Purpose) {
  try {
    localStorage.setItem(key(purpose), '1')
  } catch {
    // Then it is there again next time.
  }
}
