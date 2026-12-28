import AuthPage from '../features/auth/AuthPage'
import ConnectForm from '../features/auth/ConnectForm'
import { t } from '../shared/i18n'

/** The first page of the app for phones: it asks where Arciva runs. */
export default function ConnectServer() {
  return (
    <AuthPage>
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)]/92 p-6 shadow-[0_20px_60px_rgba(31,30,27,0.16)] backdrop-blur short:px-5 short:py-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t('Connect with your server')}</h1>
          <p className="text-sm text-[var(--text-muted,#6B645B)]">
            {t('Enter the address that opens Arciva in a browser.')}
          </p>
        </div>
        <ConnectForm className="space-y-4" />
      </div>
    </AuthPage>
  )
}
