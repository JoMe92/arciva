import { useState, type FormEvent } from 'react'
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
        className="w-full max-w-md rounded-3xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur short:px-5 short:py-3"
      >
        <h1 className="text-xl font-semibold tracking-tight">{t('Connect with your server')}</h1>
        <p className="mb-4 text-sm text-[var(--text-muted,#6B645B)] short:mb-2">
          {t('Enter the address that opens Arciva in a browser.')}
        </p>
        <label className="mb-4 block text-sm font-medium text-[var(--text-muted,#6B645B)]">
          {t('Address')}
          <input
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
            className="mt-1 w-full rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-3 py-2.5 text-[var(--text,#1F1E1B)] outline-none focus-visible:border-[var(--text,#1F1E1B)]"
          />
        </label>
        {error ? (
          <div
            role="alert"
            className="mb-4 rounded-2xl border border-[var(--danger-border,#F7C9C9)] bg-[var(--danger-surface,#FDF2F2)] px-3 py-2 text-sm text-[var(--danger,#C73A37)]"
          >
            {error}
          </div>
        ) : null}
        <button
          type="submit"
          disabled={connecting}
          className="inline-flex w-full items-center justify-center rounded-2xl border border-transparent bg-[var(--text,#1F1E1B)] px-4 py-3 text-sm font-semibold text-[var(--surface,#FFFFFF)] transition hover:bg-[var(--text,#1F1E1B)]/90 disabled:cursor-wait disabled:opacity-70"
        >
          {connecting ? t('Connecting…') : t('Connect')}
        </button>
      </form>
    </AuthPage>
  )
}
