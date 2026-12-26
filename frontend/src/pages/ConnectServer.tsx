import { useState, type FormEvent } from 'react'
import Field from '../components/Field'
import AuthPage from '../features/auth/AuthPage'
import { connectServer } from '../shared/native'
import { t } from '../shared/i18n'

/** The first page of the app for phones: it asks where Arciva runs. */
export default function ConnectServer() {
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (connecting) return
    const address = String(new FormData(event.currentTarget).get('address'))
    setError(null)
    setConnecting(true)
    try {
      // The app opens again with the address of the server.
      await connectServer(address)
    } catch (reason) {
      setError((reason instanceof Error && reason.message) || t('That did not work.'))
      setConnecting(false)
    }
  }

  return (
    <AuthPage>
      <form
        onSubmit={submit}
        className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur short:px-5 short:py-3"
      >
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('Connect with your server')}</h1>
          <p className="text-sm text-[var(--text-muted,#6B645B)]">
            {t('Enter the address that opens Arciva in a browser.')}
          </p>
        </div>
        <Field label={t('Address')}>
          {(field) => (
            <input
              {...field}
              name="address"
              type="text"
              inputMode="url"
              autoComplete="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              placeholder="photos.example.com"
              required
            />
          )}
        </Field>
        {error ? (
          <p role="alert" className="message message--danger">
            {error}
          </p>
        ) : null}
        <button type="submit" disabled={connecting} className="btn btn--primary w-full">
          {connecting ? t('Connecting…') : t('Connect')}
        </button>
      </form>
    </AuthPage>
  )
}
