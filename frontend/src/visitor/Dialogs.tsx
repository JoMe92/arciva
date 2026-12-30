import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import Field from '../components/Field'
import ModalShell from '../components/modals/ModalShell'
import { formatDate } from '../shared/format'
import { count, t } from '../shared/i18n'
import type { Gallery } from './api'
import { sendLabel } from './Guide'
import type { Visit } from './useGallery'

/** A form in a dialog that says what went wrong, and stays open then. */
function useSending(send: () => Promise<void>) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return {
    pending,
    error: error ? (
      <p role="alert" className="message message--danger">
        {error}
      </p>
    ) : null,
    submit: async (event: React.FormEvent) => {
      event.preventDefault()
      if (pending) return
      setPending(true)
      setError(null)
      try {
        await send()
      } catch (reason) {
        setError((reason as Error).message)
      } finally {
        setPending(false)
      }
    },
  }
}

export function NameDialog({ visit, sender }: { visit: Visit; sender?: string }) {
  const formId = useId()
  const [name, setName] = useState('')
  const { pending, error, submit } = useSending(() => visit.answerName(name.trim()))
  return createPortal(
    <ModalShell
      title={t('What is your name?')}
      onClose={() => void visit.answerName(null)}
      closeDisabled={pending}
      formId={formId}
      primaryLabel={t('Continue')}
      primaryDisabled={!name.trim() || pending}
    >
      <form id={formId} onSubmit={submit} className="space-y-3">
        <p className="text-body">
          {sender
            ? t('So that {sender} knows whose selection and comments these are.', { sender })
            : t('So that the photographer knows whose selection and comments these are.')}
        </p>
        <Field
          label={t('Name')}
          hint={t('Others with this link see it beside your comments. No account is needed.')}
        >
          {(field) => (
            <input
              autoFocus
              autoComplete="name"
              readOnly={pending}
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              {...field}
            />
          )}
        </Field>
        {error}
      </form>
    </ModalShell>,
    document.body
  )
}

/** What sending means, and afterwards that it has worked. */
export function SendDialog({
  open,
  visit,
  gallery,
  chosen,
  onClose,
}: {
  open: boolean
  visit: Visit
  gallery: Gallery
  chosen: number
  onClose: () => void
}) {
  const formId = useId()
  const [message, setMessage] = useState('')
  const { pending, error, submit } = useSending(async () => {
    await visit.send(message.trim())
    setMessage('')
  })
  // Keep the draft and any outstanding request while the dialog is closed.
  if (!open) return null
  const { sender, selection_limit: limit, comments_allowed, me } = gallery
  const who = sender || t('The photographer')

  if (me?.sent)
    return createPortal(
      <ModalShell title={t('Selection sent')} onClose={onClose} done>
        <div role="status" className="space-y-3 text-body">
          <p>
            {chosen
              ? count(chosen, 'Sent on {date}: {n} photo.', 'Sent on {date}: {n} photos.', {
                  date: formatDate(me.sent_at),
                })
              : t('Sent on {date}.', { date: formatDate(me.sent_at) })}
          </p>
          <p>{t('You do not have to do anything else.')}</p>
        </div>
      </ModalShell>,
      document.body
    )

  return createPortal(
    <ModalShell
      title={sendLabel(sender)}
      onClose={onClose}
      closeDisabled={pending}
      formId={formId}
      primaryLabel={
        pending
          ? t('Sending…')
          : chosen
            ? count(chosen, 'Send {n} photo', 'Send {n} photos')
            : t('Send without photos')
      }
      primaryDisabled={pending || visit.unsaved}
    >
      <form id={formId} onSubmit={submit} className="space-y-3">
        <p className="text-body">
          {!chosen
            ? t(
                'You have selected no photos. {who} has your comments and stars already. Send to say that you are done.',
                { who }
              )
            : comments_allowed
              ? count(
                  chosen,
                  '{who} then sees your {n} photo and your comments, and knows what to work on.',
                  '{who} then sees your {n} photos and your comments, and knows what to work on.',
                  { who }
                )
              : count(
                  chosen,
                  '{who} then sees your {n} photo, and knows what to work on.',
                  '{who} then sees your {n} photos, and knows what to work on.',
                  { who }
                )}
        </p>
        {limit && chosen && chosen !== limit ? (
          <p className="message">{t('Agreed: {limit}. Selected: {chosen}.', { limit, chosen })}</p>
        ) : null}
        <p className="text-body">
          {t('Afterwards, you cannot change the selection any more.')}
          {comments_allowed ? ` ${t('Comments stay possible.')}` : null}
        </p>
        <Field label={t('Message (optional)')}>
          {(field) => (
            <textarea
              rows={4}
              maxLength={2000}
              readOnly={pending}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              {...field}
            />
          )}
        </Field>
        {error}
      </form>
    </ModalShell>,
    document.body
  )
}
