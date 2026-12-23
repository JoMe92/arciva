import { useState, type FormEvent, type ReactNode } from 'react'
import { addAccount, changePassword } from '../../shared/api/auth'
import { useAuth } from './AuthContext'

const MIN_PASSWORD_LENGTH = 8

const button =
  'inline-flex h-11 items-center rounded-full border border-[var(--border,#E1D3B9)] px-5 text-[14px]'

type Form = 'password' | 'account'

function Field({
  label,
  ...input
}: { label: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className'>) {
  return (
    <label className="block text-[13px] font-medium">
      <span className="mb-1 block">{label}</span>
      <input
        required
        {...input}
        className="h-11 w-full rounded-[14px] border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 text-[14px]"
      />
    </label>
  )
}

/** The account that is logged in, and what can be done with it. */
export default function AccountSettings() {
  const { user } = useAuth()
  const [form, setForm] = useState<Form | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const open = (next: Form) => {
    setDone(null)
    setForm(next)
  }
  const finish = (message: string) => {
    setForm(null)
    setDone(message)
  }

  return (
    <section className="space-y-3">
      <h3 className="text-[15px] font-semibold">Account</h3>
      <p className="break-words text-[13px] text-[var(--text-muted,#6B645B)]">{user?.email}</p>
      {form === 'password' ? (
        <AccountForm
          action="Change password"
          onCancel={() => setForm(null)}
          onSubmit={async (data) => {
            await changePassword({
              current_password: String(data.get('current')),
              new_password: String(data.get('new')),
            })
            finish('The password is changed. All other devices are logged out.')
          }}
        >
          {/* Tells password managers which account this is. */}
          <input type="hidden" autoComplete="username" value={user?.email ?? ''} readOnly />
          <Field
            label="Current password"
            name="current"
            type="password"
            autoComplete="current-password"
            autoFocus
          />
          <Field
            label={`New password (at least ${MIN_PASSWORD_LENGTH} characters)`}
            name="new"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
          />
        </AccountForm>
      ) : form === 'account' ? (
        <AccountForm
          action="Add account"
          onCancel={() => setForm(null)}
          onSubmit={async (data) => {
            const { email } = await addAccount({
              email: String(data.get('email')),
              password: String(data.get('password')),
            })
            finish(`${email} can log in now and has a library of its own.`)
          }}
        >
          <Field label="Email" name="email" type="email" autoComplete="off" autoFocus />
          <Field
            label={`Password (at least ${MIN_PASSWORD_LENGTH} characters)`}
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={MIN_PASSWORD_LENGTH}
          />
        </AccountForm>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => open('password')} className={button}>
            Change password
          </button>
          <button type="button" onClick={() => open('account')} className={button}>
            Add account
          </button>
        </div>
      )}
      {done ? (
        <p role="status" className="text-[13px] text-[var(--river-700,#2C5B58)]">
          {done}
        </p>
      ) : null}
    </section>
  )
}

function AccountForm({
  action,
  onSubmit,
  onCancel,
  children,
}: {
  action: string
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
      setError(reason instanceof Error ? reason.message : 'That did not work.')
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="max-w-sm space-y-3">
      {children}
      {error ? (
        <p role="alert" className="text-[13px] text-[var(--danger,#C73A37)]">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-11 items-center rounded-full bg-[var(--primary,#A56A4A)] px-5 text-[14px] text-[var(--primary-contrast,#FFFFFF)] disabled:opacity-50"
        >
          {action}
        </button>
        <button type="button" onClick={onCancel} className={button}>
          Cancel
        </button>
      </div>
    </form>
  )
}
