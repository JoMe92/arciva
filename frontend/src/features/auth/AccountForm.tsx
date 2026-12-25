import { useState, type FormEvent, type ReactNode } from 'react'
import { t } from '../../shared/i18n'

/** The server also refuses passwords that are used often, and says so. */
export const MIN_PASSWORD_LENGTH = 12

export function Field({
  label,
  ...input
}: { label: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'>) {
  return (
    <label className="field-label">
      {label}
      <input required {...input} className="field" />
    </label>
  )
}

/** Changes that matter ask for it again, in case somebody else sits at this device. */
export const OwnPassword = (props: { autoFocus?: boolean }) => (
  <Field
    label={t('Your own password')}
    name="own"
    type="password"
    autoComplete="current-password"
    {...props}
  />
)

/** One change of an account, with its error next to the button. */
export default function AccountForm({
  action,
  danger = false,
  onSubmit,
  onCancel,
  children,
}: {
  action: string
  danger?: boolean
  onSubmit: (data: FormData) => Promise<void>
  onCancel: () => void
  children: ReactNode
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError(null)
    try {
      await onSubmit(new FormData(event.currentTarget))
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('That did not work.'))
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="max-w-sm space-y-3">
      {children}
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className={`btn ${danger ? 'btn--danger' : 'btn--primary'}`}
        >
          {action}
        </button>
        <button type="button" onClick={onCancel} className="btn btn--secondary">
          {t('Cancel')}
        </button>
      </div>
    </form>
  )
}
