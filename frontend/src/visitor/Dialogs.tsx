import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import ModalShell from '../components/modals/ModalShell'
import { count, t } from '../shared/i18n'
import type { Visit } from './useGallery'

/** A form in a dialog that says what went wrong, and stays open then. */
function useSending(send: () => Promise<void>) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  return {
    pending,
    error: error ? (
      <p role="alert" className="field-error">
        {error}
      </p>
    ) : null,
    submit: async (event: React.FormEvent) => {
      event.preventDefault()
      setPending(true)
      setError(null)
      try {
        await send()
      } catch (reason) {
        setError((reason as Error).message)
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
        <label className="field-label">
          {t('Name')}
          <input
            autoFocus
            autoComplete="name"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="field"
          />
          <span className="field-hint">
            {t('Others with this link see it beside your comments. No account is needed.')}
          </span>
        </label>
        {error}
      </form>
    </ModalShell>,
    document.body
  )
}

export function SendDialog({
  visit,
  chosen,
  onClose,
}: {
  visit: Visit
  chosen: number
  onClose: () => void
}) {
  const formId = useId()
  const [message, setMessage] = useState('')
  const { pending, error, submit } = useSending(async () => {
    await visit.send(message.trim())
    onClose()
  })
  return createPortal(
    <ModalShell
      title={count(chosen, 'Send {n} chosen photo', 'Send {n} chosen photos')}
      onClose={onClose}
      closeDisabled={pending}
      formId={formId}
      primaryLabel={pending ? t('Sending…') : t('Send')}
      primaryDisabled={pending}
    >
      <form id={formId} onSubmit={submit} className="space-y-3">
        <p className="text-body">
          {t(
            'Afterwards, your selection cannot be changed, unless the photographer allows it again. Comments stay possible.'
          )}
        </p>
        <label className="field-label">
          {t('Message (optional)')}
          <textarea
            rows={4}
            maxLength={2000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            className="field"
          />
        </label>
        {error}
      </form>
    </ModalShell>,
    document.body
  )
}
