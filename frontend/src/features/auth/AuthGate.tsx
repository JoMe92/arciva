import React, { useCallback, useEffect, useState } from 'react'
import StoneTrailLogo from '../../components/StoneTrailLogo'
import { signupOpen } from '../../shared/api/auth'
import { useAuth } from './AuthContext'

type AuthMode = 'login' | 'signup'

const MIN_PASSWORD_LENGTH = 8

export const AuthGate: React.FC = () => {
  const { login, signup } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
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

  const handleSubmit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault()
      if (submitting) return
      setError(null)
      setSubmitting(true)
      try {
        if (mode === 'login') {
          await login(email, password)
        } else {
          await signup(email, password)
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Authentication failed'
        setError(message || 'Authentication failed')
      } finally {
        setSubmitting(false)
      }
    },
    [email, login, mode, password, signup, submitting]
  )

  const heading = mode === 'login' ? 'Log in' : 'Create the first account'
  const actionLabel = mode === 'login' ? 'Log in' : 'Create account'

  const isDisabled = submitting || !email.trim() || password.length < MIN_PASSWORD_LENGTH

  return (
    <div className="relative min-h-screen overflow-hidden bg-[var(--surface-subtle,#FBF7EF)] text-[var(--text,#1F1E1B)]">
      <div className="auth-visual" aria-hidden />
      <div className="auth-visual-veil" aria-hidden />
      <div className="relative flex min-h-screen flex-col">
        <div className="mx-auto w-full max-w-7xl px-6 pt-8 sm:px-8 lg:px-10 short:pt-3">
          <StoneTrailLogo
            title="Archiver"
            slogan="Organize once, find forever."
            className="drop-shadow-sm"
          />
        </div>
        <div className="mx-auto flex w-full max-w-6xl flex-1 items-center justify-center px-4 pb-12 pt-6 sm:pt-10 lg:pb-16 short:pb-3 short:pt-2">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-md rounded-3xl short:max-w-2xl short:px-5 short:py-3 border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur"
          >
            <div className="mb-4 short:mb-2">
              <h1 className="text-xl font-semibold tracking-tight">{heading}</h1>
              <p className="text-sm text-[var(--text-muted,#6B645B)] short:hidden">
                {mode === 'login'
                  ? 'Access your Archiver library.'
                  : 'It is for you. More accounts can be added in the settings later.'}
              </p>
            </div>
            <div className="short:grid short:grid-cols-2 short:gap-4">
              <label className="mb-4 block text-sm font-medium text-[var(--text-muted,#6B645B)]">
                Email
                <input
                  data-testid="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-1 w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[var(--text,#1F1E1B)] outline-none focus-visible:border-[var(--text,#1F1E1B)]"
                />
              </label>
              <label className="mb-4 block text-sm font-medium text-[var(--text-muted,#6B645B)]">
                Password
                <input
                  data-testid="login-password"
                  type="password"
                  minLength={MIN_PASSWORD_LENGTH}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="mt-1 w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[var(--text,#1F1E1B)] outline-none focus-visible:border-[var(--text,#1F1E1B)]"
                />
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
              disabled={isDisabled}
              className="inline-flex w-full items-center justify-center rounded-2xl border border-transparent bg-[var(--text,#1F1E1B)] px-4 py-3 text-sm font-semibold text-[var(--surface,#FFFFFF)] transition hover:bg-[var(--text,#1F1E1B)]/90 disabled:cursor-not-allowed disabled:bg-[var(--border,#E1D3B9)]"
            >
              {submitting ? 'Please wait…' : actionLabel}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export default AuthGate
