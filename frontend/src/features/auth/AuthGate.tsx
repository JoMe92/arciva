import React, { useEffect, useRef, useState } from 'react'
import StoneTrailLogo from '../../components/StoneTrailLogo'
import { signupState } from '../../shared/api/auth'
import { MIN_PASSWORD_LENGTH } from './AccountForm'
import { useAuth } from './AuthContext'

type AuthMode = 'login' | 'signup'

/** Status of a login whose password is right, but that needs a second factor. */
const CODE_NEEDED = 428

/** Whether others in the network could read the password on its way. */
function isReadable({ protocol, hostname }: Location): boolean {
  const isPrivate =
    /^(localhost|127\.|\[::1\]|10\.0\.2\.2$)/.test(hostname) ||
    // Tailscale encrypts what is sent to these.
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(hostname) ||
    hostname.endsWith('.ts.net')
  return protocol === 'http:' && !isPrivate
}

/** On a phone, the keyboard would cover the page before anybody has read it. */
const hasKeyboard = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false

export const AuthGate: React.FC = () => {
  const { login, signup } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [passwordShown, setPasswordShown] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [codeAsked, setCodeAsked] = useState(false)
  const [setupCodeNeeded, setSetupCodeNeeded] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    signupState().then(
      ({ open, needs_code }) => {
        if (!active || !open) return
        setMode('signup')
        setSetupCodeNeeded(needs_code)
      },
      // The login shows what is wrong with the connection.
      () => {}
    )
    return () => {
      active = false
    }
  }, [])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    // From the fields: some password managers fill them without telling the page.
    const data = new FormData(event.currentTarget)
    const authenticate = mode === 'login' ? login : signup
    const code = String(data.get('code') ?? '').trim() || undefined
    setError(null)
    setPasswordShown(false)
    setSubmitting(true)
    try {
      await authenticate(String(data.get('email')), String(data.get('password')), code)
    } catch (err) {
      if ((err as { status?: number }).status === CODE_NEEDED) {
        setCodeAsked(true)
        return
      }
      setError((err instanceof Error && err.message) || 'Authentication failed')
      // Ready for the next attempt.
      const field = codeAsked
        ? formRef.current?.querySelector<HTMLInputElement>('[name="code"]')
        : passwordRef.current
      field?.focus()
      field?.select()
    } finally {
      setSubmitting(false)
    }
  }

  const heading = mode === 'login' ? 'Log in' : 'Create the first account'
  const actionLabel = mode === 'login' ? 'Log in' : 'Create account'

  return (
    <div className="relative min-h-dvh overflow-hidden bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <div className="auth-visual" aria-hidden />
      <div className="auth-visual-veil" aria-hidden />
      <div className="relative flex min-h-dvh flex-col">
        <div className="mx-auto w-full max-w-7xl px-6 pt-8 sm:px-8 lg:px-10 short:pt-3">
          <StoneTrailLogo
            title="Arciva"
            slogan="Organize once, find forever."
            className="drop-shadow-sm"
          />
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-1 items-start justify-center px-4 sm:items-center pb-12 pt-6 sm:pt-10 lg:pb-16 short:pb-3 short:pt-2">
          <form
            ref={formRef}
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-3xl short:max-w-2xl short:px-5 short:py-3 border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur"
          >
            <div className="mb-4 short:mb-2">
              <h1 className="text-xl font-semibold tracking-tight">{heading}</h1>
              <p className="text-sm text-[var(--text-muted,#6B645B)] short:hidden">
                {mode === 'login'
                  ? 'Access your Arciva library.'
                  : 'Next, you can bring your photos from Lightroom, Capture One or another app. More accounts can be added in the settings later.'}
              </p>
            </div>
            <div className="short:grid short:grid-cols-2 short:gap-4">
              <label className="mb-4 block text-sm font-medium text-[var(--text-muted,#6B645B)]">
                Email
                <input
                  data-testid="login-email"
                  type="email"
                  name="email"
                  autoComplete="username"
                  autoCapitalize="none"
                  enterKeyHint="next"
                  autoFocus={hasKeyboard()}
                  required
                  className="mt-1 w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[var(--text,#1F1E1B)] outline-none focus-visible:border-[var(--text,#1F1E1B)]"
                />
              </label>
              <label className="mb-4 block text-sm font-medium text-[var(--text-muted,#6B645B)]">
                {mode === 'signup'
                  ? `Password (at least ${MIN_PASSWORD_LENGTH} characters)`
                  : 'Password'}
                <span className="relative mt-1 block">
                  <input
                    ref={passwordRef}
                    data-testid="login-password"
                    type={passwordShown ? 'text' : 'password'}
                    name="password"
                    minLength={mode === 'signup' ? MIN_PASSWORD_LENGTH : undefined}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="go"
                    required
                    className="w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] py-2.5 pl-3 pr-16 text-[var(--text,#1F1E1B)] outline-none focus-visible:border-[var(--text,#1F1E1B)]"
                  />
                  <button
                    type="button"
                    aria-label={passwordShown ? 'Hide password' : 'Show password'}
                    onClick={() => setPasswordShown((shown) => !shown)}
                    className="absolute inset-y-0 right-0 rounded-2xl px-3.5 text-[13px] hover:text-[var(--text,#1F1E1B)]"
                  >
                    {passwordShown ? 'Hide' : 'Show'}
                  </button>
                </span>
              </label>
            </div>
            {codeAsked || setupCodeNeeded ? (
              <label className="field-label mb-4">
                {codeAsked ? 'Code of your authenticator app' : 'Setup code'}
                <input
                  // Asked for only now, so it is what the user does next.
                  autoFocus={codeAsked}
                  name="code"
                  autoComplete={codeAsked ? 'one-time-code' : 'off'}
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="go"
                  maxLength={100}
                  required
                  className="field"
                />
                <span className="field-hint">
                  {codeAsked
                    ? 'Without your phone, use one of your recovery codes.'
                    : 'It is in the log of the server, so that nobody else can set it up.'}
                </span>
              </label>
            ) : null}
            {isReadable(window.location) ? (
              <p className="message message--warning mb-4">
                This connection is not encrypted. Others in this network can read your password and
                see your photos.
              </p>
            ) : null}
            {error ? (
              <div
                role="alert"
                className="mb-4 rounded-2xl border border-[var(--danger-border,#F7C9C9)] bg-[var(--danger-surface,#FDF2F2)] px-3 py-2 text-sm text-[var(--danger,#C73A37)]"
              >
                {error}
              </div>
            ) : null}
            <button
              data-testid="login-submit"
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center rounded-2xl border border-transparent bg-[var(--text,#1F1E1B)] px-4 py-3 text-sm font-semibold text-[var(--surface,#FFFFFF)] transition hover:bg-[var(--text,#1F1E1B)]/90 disabled:cursor-wait disabled:opacity-70"
            >
              {submitting ? (mode === 'login' ? 'Logging in…' : 'Creating account…') : actionLabel}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export default AuthGate
