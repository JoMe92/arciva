import { useState } from 'react'
import AuthPage from '../features/auth/AuthPage'
import ConnectForm from '../features/auth/ConnectForm'
import { t } from '../shared/i18n'

/** Choosing the phone opens the bundled library. Only the server form checks an address. */
export default function ConnectServer({ openPhone }: { openPhone?: () => Promise<void> }) {
  const [server, setServer] = useState(false)
  const [opening, setOpening] = useState(false)
  const [failed, setFailed] = useState(false)
  const start = async () => {
    if (!openPhone || opening) return
    setFailed(false)
    setOpening(true)
    try {
      await openPhone()
    } catch {
      setOpening(false)
      setFailed(true)
    }
  }
  return (
    <AuthPage>
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur short:px-5 short:py-3">
        {openPhone && !server ? (
          <>
            <h1 className="text-xl font-semibold tracking-tight">
              {t('Your photos on this phone')}
            </h1>
            <p className="text-sm text-[var(--text-muted)]">
              {t(
                'Choose albums and edit photos without an account. You can connect a server later in Settings.'
              )}
            </p>
            {failed && (
              <p role="alert" className="message message--danger">
                {t('That did not work.')}
              </p>
            )}
            <button
              type="button"
              className="btn btn--primary w-full"
              disabled={opening}
              onClick={() => void start()}
            >
              {t('Use on this phone')}
            </button>
            <button
              type="button"
              className="btn btn--secondary w-full"
              disabled={opening}
              onClick={() => setServer(true)}
            >
              {t('Connect with your server')}
            </button>
          </>
        ) : (
          <>
            <div>
              <h1 className="text-xl font-semibold tracking-tight">
                {t('Connect with your server')}
              </h1>
              <p className="text-sm text-[var(--text-muted,#6B645B)]">
                {t('Enter the address that opens Arciva in a browser.')}
              </p>
            </div>
            <ConnectForm
              className="space-y-4"
              goBack={openPhone ? () => setServer(false) : undefined}
            />
          </>
        )}
      </div>
    </AuthPage>
  )
}
