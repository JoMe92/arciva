import React, { useEffect, useRef, useState } from 'react'
import type { RequestError } from '../../shared/api/request'
import { signupState, type SignupState } from '../../shared/api/auth'
import { useNoConnection } from '../../shared/hooks/useNoConnection'
import { serverOrigin } from '../../shared/native'
import Disclosure from '../../components/Disclosure'
import Field from '../../components/Field'
import HelpLink from '../../components/HelpLink'
import LoadFailed from '../../components/LoadFailed'
import Loading from '../../components/Loading'
import { MIN_PASSWORD_LENGTH } from './AccountForm'
import { useAuth } from './AuthContext'
import LibrarySwitch from '../phone/LibrarySwitch'
import AuthPage from './AuthPage'
import ChangeServer from './ChangeServer'
import { rich, t } from '../../shared/i18n'

const CARD =
  'w-full max-w-md space-y-4 rounded-3xl short:space-y-2 short:max-w-2xl short:px-5 short:py-3 border border-border bg-surface/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur'
const CHECK_TIMEOUT_MS = 15_000
type Entry = SignupState | 'checking' | 'failed' | 'otherServer'

/** Status of a login whose password is right, but that needs a second factor. */
const CODE_NEEDED = 428
/** While there is no account, only a wrong setup code is refused like this. */
const REFUSED = 403

/** Whether others in the network could read the password on its way. */
function passwordIsReadable(): boolean {
  const { protocol, hostname } = new URL(serverOrigin())
  const isPrivate =
    /^(localhost|127\.|\[::1\]|10\.0\.2\.2$)/.test(hostname) ||
    // Tailscale encrypts what is sent to these.
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(hostname) ||
    hostname.endsWith('.ts.net')
  return protocol === 'http:' && !isPrivate
}

/** On a phone, the keyboard would cover the page before anybody has read it. */
const hasKeyboard = () => window.matchMedia?.('(hover: hover) and (pointer: fine)').matches ?? false

// On iOS the page address stays the same when the selected server changes.
export const AuthGate = () => <ServerEntry key={serverOrigin()} />

function ServerEntry() {
  const { login, signup } = useAuth()
  const offline = useNoConnection()
  const [entry, setEntry] = useState<Entry>('checking')
  const [passwordShown, setPasswordShown] = useState(false)
  const passwordRef = useRef<HTMLInputElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const [codeAsked, setCodeAsked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [emailError, setEmailError] = useState<string>()
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (entry === 'failed' || entry === 'otherServer') {
      const retry = () => setEntry('checking')
      window.addEventListener('online', retry)
      return () => window.removeEventListener('online', retry)
    }
    // A reconnect must leave a password or a second factor already entered in place.
    if (entry !== 'checking' || offline) return
    const stop = new AbortController()
    const timer = window.setTimeout(() => {
      stop.abort()
      setEntry('failed')
    }, CHECK_TIMEOUT_MS)
    signupState(stop.signal).then(
      (state) => {
        if (!stop.signal.aborted) setEntry(state ?? 'failed')
      },
      (reason: unknown) => {
        if (stop.signal.aborted) return
        // The native apps recognise a different server at a familiar address.
        const other =
          reason instanceof Error &&
          reason.message ===
            'Another server answers at this address. If yours was set up anew, choose it again.'
        setEntry(other ? 'otherServer' : 'failed')
      }
    )
    return () => {
      window.clearTimeout(timer)
      stop.abort()
    }
  }, [entry, offline])

  if (typeof entry === 'string') {
    return (
      <AuthPage>
        <div className={CARD}>
          <h1 className="text-xl font-semibold tracking-tight">{t('Welcome to Arciva')}</h1>
          {entry !== 'checking' && !offline ? (
            <LoadFailed onRetry={() => setEntry('checking')}>
              {entry === 'otherServer'
                ? t(
                    'A different server answered at this address. Check the address before choosing the server again.'
                  )
                : t(
                    'Arciva could not check for an existing account. Check your connection to the server.'
                  )}
            </LoadFailed>
          ) : (
            <Loading
              inlineOfflineHint={t('Arciva will check for an account when the connection is back.')}
            >
              {t('Checking for an existing account…')}
            </Loading>
          )}
          <ChangeServer />
        </div>
      </AuthPage>
    )
  }

  const mode = entry.open ? 'signup' : 'login'
  const setupCodeNeeded = entry.needs_code

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    // From the fields: some password managers fill them without telling the page.
    const data = new FormData(event.currentTarget)
    const authenticate = mode === 'login' ? login : signup
    const code = String(data.get('code') ?? '').trim() || undefined
    setEmailError(undefined)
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
      if ((err as RequestError).field === 'email') {
        setEmailError((err as RequestError).message)
        const email = formRef.current?.querySelector<HTMLInputElement>('[name="email"]')
        email?.focus()
        email?.select()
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
      <form ref={formRef} onSubmit={handleSubmit} className={CARD}>
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{heading}</h1>
          <p className="text-sm text-text-muted short:hidden">
            {mode === 'login'
              ? t('Access your Arciva library.')
              : t(
                  'Next, you can bring your photos from Lightroom, Capture One or another app. More accounts can be added in the settings later.'
                )}
          </p>
        </div>
        <div className="space-y-4 short:grid short:grid-cols-2 short:gap-4 short:space-y-0">
          <Field label={t('Email')} error={emailError}>
            {(field) => (
              <input
                {...field}
                data-testid="login-email"
                type="email"
                name="email"
                onChange={() => setEmailError(undefined)}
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
        {passwordIsReadable() ? (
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
          <Disclosure bare title={t('Forgot your password?')}>
            <p>
              {rich(
                'Arciva sends no emails. Ask the owner of this server: under Settings, Accounts of this server, the owner can set a new password for you. If you are the owner, <0>set it on the server</0>.',
                [<HelpLink to="forgottenPassword" />]
              )}
            </p>
          </Disclosure>
        ) : null}
        {submitting ? null : <LibrarySwitch atLogin />}
        <ChangeServer />
      </form>
    </AuthPage>
  )
}

export default AuthGate
