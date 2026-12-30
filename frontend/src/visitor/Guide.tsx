import { useState, type ReactNode } from 'react'
import Disclosure from '../components/Disclosure'
import { count, rich, t } from '../shared/i18n'
import { canDownload, type Gallery } from './api'

/** What the owner expects of a visitor, most important first. Null: only to look. */
export type Purpose = 'selection' | 'feedback' | 'downloads' | null

export const purposeOf = (gallery: Gallery): Purpose =>
  gallery.selection
    ? 'selection'
    : gallery.comments_allowed || gallery.stars
      ? 'feedback'
      : canDownload(gallery) && gallery.photos.length > 1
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
export function Guide({ gallery }: { gallery: Gallery }) {
  const { sender, selection_limit: limit } = gallery
  const purpose = purposeOf(gallery)
  const [open, setOpen] = useState(() => !wasClosed(purpose))
  const steps: ReactNode[] = []
  let title = ''
  if (purpose === 'selection') {
    title = t('How to select')
    steps.push(
      [
        t('Tap the circle to select a photo.'),
        limit && gallery.photos.length > 1
          ? count(limit, '{n} photo is agreed.', '{n} photos are agreed.')
          : null,
      ]
        .filter(Boolean)
        .join(' '),
      openPhoto(gallery),
      rich('Tap <0>{button}</0> at the bottom.', [<strong />], { button: t('Send selection') })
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
    <section aria-label={title} className="border-t border-border pt-1">
      <Disclosure
        bare
        title={title}
        open={open}
        onToggle={(next) => {
          setOpen(next)
          if (!next) rememberClosed(purpose)
        }}
      >
        {steps.length ? (
          <ol className="list-decimal space-y-1 pl-5 text-footnote">
            {steps.filter(Boolean).map((step, index) => (
              <li key={index}>{step}</li>
            ))}
          </ol>
        ) : null}
        {purpose === 'downloads' ? (
          <p className="text-footnote">{t('Download all at once, or select only some of them.')}</p>
        ) : purpose === 'selection' && canDownload(gallery) ? (
          <p className="field-hint">{t('Downloading does not send your selection.')}</p>
        ) : null}
      </Disclosure>
    </section>
  )
}

/** Without the link in it, because that is a secret. */
const key = (purpose: Purpose) => `arciva-visitor-knows-${purpose}`

function wasClosed(purpose: Purpose): boolean {
  try {
    return localStorage.getItem(key(purpose)) !== null
  } catch {
    return false
  }
}

function rememberClosed(purpose: Purpose) {
  try {
    localStorage.setItem(key(purpose), '1')
  } catch {
    // Then it is there again next time.
  }
}
