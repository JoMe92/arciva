import React, { useEffect, useRef, useState } from 'react'
import { signupOpen } from '../../shared/api/auth'
import { disconnectServer, isNative } from '../../shared/native'
import { useAuth } from './AuthContext'
import AuthPage from './AuthPage'

type AuthMode = 'login' | 'signup'

const MIN_PASSWORD_LENGTH = 8

/** On a phone, the keyboard would cover the page before anybody has read it. */
const hasKeyboard = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false

export const AuthGate: React.FC = () => {
  const { login, signup } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [passwordShown, setPasswordShown] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    signupOpen().then(
      (open) => active && open && setMode('signup'),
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
    setError(null)
    setPasswordShown(false)
    setSubmitting(true)
    try {
      await authenticate(String(data.get('email')), String(data.get('password')))
    } catch (err) {
      setError((err instanceof Error && err.message) || 'Authentication failed')
      // Ready for the next attempt.
      passwordRef.current?.focus()
      passwordRef.current?.select()
    } finally {
      setSubmitting(false)
    }
  }

  const heading = mode === 'login' ? 'Log in' : 'Create the first account'
  const actionLabel = mode === 'login' ? 'Log in' : 'Create account'

  return (
    <AuthPage>
      <form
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
            Password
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
        {isNative() ? (
          <button
            type="button"
            onClick={() => void disconnectServer()}
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center break-all text-[13px] text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]"
          >
            {window.location.host} · Change server
          </button>
        ) : null}
      </form>
    </AuthPage>
  )
}

export default AuthGate
