import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react'
import type { RequestError } from '../../shared/api/request'
import FieldBlock from '../../components/Field'
import { fromServer, t } from '../../shared/i18n'

/** The server also refuses passwords that are used often, and says so. */
export const MIN_PASSWORD_LENGTH = 12

type Problem = { name?: string; message: string }
const FormError = createContext<Problem | null>(null)

// The same refusal can refer to different inputs in the owner's and the user's forms.
const newPassword = ['new', 'password']
const fields: Record<string, string[]> = {
  'The current password is wrong.': ['current', 'own'],
  'There is an account with this email address already.': ['email'],
  'This password is easy to guess. Please choose another one.': newPassword,
  'This password is too close to your email address.': newPassword,
  [`Use at least ${MIN_PASSWORD_LENGTH} characters for the password.`]: newPassword,
  'Use at most 256 characters for the password.': newPassword,
  'This code is wrong. Is the clock of the phone right?': ['code'],
  'This code is wrong or was used already.': ['code'],
}

function problemFor(reason: unknown, data: Pick<FormData, 'has'>): Problem {
  const message = (reason instanceof Error && reason.message) || t('That did not work.')
  const field = (reason as RequestError | null)?.field
  if (field && data.has(field)) return { name: field, message }
  // The request has already translated the server's sentence.
  const match = Object.entries(fields).find(([sentence]) => fromServer(sentence) === message)
  return { message, name: match?.[1].find((name) => data.has(name)) }
}

export function Field({
  label,
  name,
  ...input
}: { label: string; name: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'className'>) {
  const problem = useContext(FormError)
  const error = problem?.name === name ? problem : null
  const ref = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    if (error) ref.current?.focus()
  }, [error])

  return (
    <FieldBlock label={label} error={error?.message}>
      {(field) => <input ref={ref} name={name} required enterKeyHint="go" {...input} {...field} />}
    </FieldBlock>
  )
}

/** Changes that matter ask for it again, in case somebody else sits at this device. */
export const OwnPassword = (
  props: Pick<InputHTMLAttributes<HTMLInputElement>, 'autoFocus' | 'enterKeyHint' | 'onChange'>
) => (
  <Field
    label={t('Your own password')}
    name="own"
    type="password"
    autoComplete="current-password"
    {...props}
  />
)

/** A device connection uses the same password field, but its own dialog buttons. */
export function ConnectionPassword({ error, clear }: { error: Error | null; clear: () => void }) {
  // Device polling must not move focus back after the user has left the field.
  const problem = useMemo(() => error && problemFor(error, new Set(['own'])), [error])
  return (
    <FormError.Provider value={problem}>
      <OwnPassword autoFocus onChange={problem?.name ? clear : undefined} />
      {problem && !problem.name ? (
        <p role="alert" className="message message--danger">
          {problem.message}
        </p>
      ) : null}
    </FormError.Provider>
  )
}

/** One change of an account. Only errors without a matching field go above the buttons. */
export default function AccountForm({
  action,
  danger = false,
  main = false,
  onSubmit,
  onCancel,
  keepOpen,
  children,
}: {
  action: string
  danger?: boolean
  /** On a page where this is the one thing to do. In a section, no button is filled. */
  main?: boolean
  onSubmit: (data: FormData) => Promise<void>
  onCancel: () => void
  /** While waiting for an answer that cannot be requested again. */
  keepOpen?: (waiting: boolean) => void
  children: ReactNode
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<Problem | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    setPending(true)
    keepOpen?.(true)
    setError(null)
    try {
      await onSubmit(data)
    } catch (reason) {
      setError(problemFor(reason, data))
      setPending(false)
    } finally {
      keepOpen?.(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      onChange={({ target }) => {
        if (target instanceof HTMLInputElement && target.name === error?.name) setError(null)
      }}
      className="space-y-3"
    >
      <FormError.Provider value={error}>{children}</FormError.Provider>
      {error && !error.name ? (
        <p role="alert" className="message message--danger">
          {error.message}
        </p>
      ) : null}
      {/* As in every dialog: the way out on the left, the action on its right. */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={pending && Boolean(keepOpen)}
          className="btn btn--secondary"
        >
          {t('Cancel')}
        </button>
        <button
          type="submit"
          disabled={pending}
          className={`btn ${danger ? 'btn--danger-plain' : main ? 'btn--primary' : 'btn--secondary'}`}
        >
          {pending && keepOpen ? t('Checking…') : action}
        </button>
      </div>
    </form>
  )
}
