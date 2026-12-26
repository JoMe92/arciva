import React, { useEffect, useRef, useState } from 'react'
import { signupState } from '../../shared/api/auth'
import Disclosure from '../../components/Disclosure'
import Field from '../../components/Field'
import HelpLink from '../../components/HelpLink'
import { MIN_PASSWORD_LENGTH } from './AccountForm'
import { disconnectServer, isNative, serverOrigin } from '../../shared/native'
import { useAuth } from './AuthContext'
import AuthPage from './AuthPage'
import { rich, t } from '../../shared/i18n'

type AuthMode = 'login' | 'signup'

/** Status of a login whose password is right, but that needs a second factor. */
const CODE_NEEDED = 428
/** While there is no account, only a wrong setup code is refused like this. */
const REFUSED = 403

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
      setError((err instanceof Error && err.message) || t('Authentication failed'))
      // Ready for the next attempt, in the field that was wrong.
      const wrongCode = setupCodeNeeded && (err as { status?: number }).status === REFUSED
      const field =
        codeAsked || wrongCode
          ? formRef.current?.querySelector<HTMLInputElement>('[name="code"]')
          : passwordRef.current
      field?.focus()
      field?.select()
    } finally {
      setSubmitting(false)
    }
  }

  const heading = mode === 'login' ? t('Log in') : t('Create the first account')
  const actionLabel = mode === 'login' ? t('Log in') : t('Create account')

  return (
    <AuthPage>
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-4 rounded-3xl short:space-y-2 short:max-w-2xl short:px-5 short:py-3 border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur"
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{heading}</h1>
          <p className="text-sm text-[var(--text-muted,#6B645B)] short:hidden">
            {mode === 'login'
              ? t('Access your Arciva library.')
              : t(
                  'Next, you can bring your photos from Lightroom, Capture One or another app. More accounts can be added in the settings later.'
                )}
          </p>
        </div>
        <div className="space-y-4 short:grid short:grid-cols-2 short:gap-4 short:space-y-0">
          <Field label={t('Email')}>
            {(field) => (
              <input
                {...field}
                data-testid="login-email"
                type="email"
                name="email"
                autoComplete="username"
                autoCapitalize="none"
                enterKeyHint="next"
                autoFocus={hasKeyboard()}
                required
              />
            )}
          </Field>
          <Field
            label={
              mode === 'signup'
                ? t('Password (at least {MIN_PASSWORD_LENGTH} characters)', { MIN_PASSWORD_LENGTH })
                : t('Password')
            }
          >
            {(field) => (
              <span className="relative block">
                <input
                  {...field}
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
                  className="field pr-24"
                />
                <button
                  type="button"
                  aria-label={passwordShown ? t('Hide password') : t('Show password')}
                  onClick={() => setPasswordShown((shown) => !shown)}
                  className="absolute inset-y-0 right-0 rounded-card px-4 text-footnote text-text-muted hover:text-text"
                >
                  {passwordShown ? t('Hide') : t('Show')}
                </button>
              </span>
            )}
          </Field>
        </div>
        {codeAsked || setupCodeNeeded ? (
          <Field
            label={codeAsked ? t('Code of your authenticator app') : t('Setup code')}
            hint={
              codeAsked
                ? t('Without your phone, use one of your recovery codes.')
                : t('It is in the log of the server, so that nobody else can set it up.')
            }
          >
            {(field) => (
              <input
                {...field}
                // Asked for only now, so it is what the user does next.
                autoFocus={codeAsked}
                name="code"
                autoComplete={codeAsked ? 'one-time-code' : 'off'}
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                maxLength={100}
                required
              />
            )}
          </Field>
        ) : null}
        {isReadable(window.location) ? (
          <p className="message message--warning">
            {t(
              'This connection is not encrypted. Others in this network can read your password and see your photos.'
            )}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="message message--danger">
            {error}
          </p>
        ) : null}
        <button
          data-testid="login-submit"
          type="submit"
          disabled={submitting}
          className="btn btn--primary w-full"
        >
          {submitting
            ? mode === 'login'
              ? t('Logging in…')
              : t('Creating account…')
            : actionLabel}
        </button>
        {mode === 'login' ? (
          <Disclosure title={t('Forgot your password?')}>
            <p>
              {rich(
                'Arciva sends no emails. Ask the owner of this server: under Settings, Accounts of this server, the owner can set a new password for you. If you are the owner, <0>set it on the server</0>.',
                [<HelpLink to="forgottenPassword" />]
              )}
            </p>
          </Disclosure>
        ) : null}
        {isNative() ? (
          <button
            type="button"
            onClick={() => void disconnectServer()}
            className="inline-flex min-h-11 w-full items-center justify-center break-all text-[13px] text-[var(--text-muted,#6B645B)] hover:text-[var(--text,#1F1E1B)]"
          >
            {t('{host} · Change server', { host: new URL(serverOrigin()).host })}
          </button>
        ) : null}
      </form>
    </AuthPage>
  )
}

export default AuthGate
