import { useState } from 'react'
import { useAuth } from './AuthContext'
import LibrarySwitch from '../phone/LibrarySwitch'
import AuthPage from './AuthPage'
import SecondFactor from './SecondFactor'
import { t } from '../../shared/i18n'

/** For servers that require a second factor. Stays until the recovery codes are kept. */
export default function SecondFactorGate() {
  const { logout, noteChange } = useAuth()
  const [hold, setHold] = useState(false)
  return (
    <AuthPage>
      <div className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-6">
        <p className="text-body">
          {t(
            'This server requires a second factor. Set it up to continue. You need an authenticator app, for example on your phone.'
          )}
        </p>
        {hold ? null : <LibrarySwitch atLogin />}
        <SecondFactor
          keepOpen={setHold}
          onDone={() => noteChange({ second_factor_missing: false })}
        />
        <button
          type="button"
          disabled={hold}
          onClick={() => void logout()}
          className="btn btn--secondary"
        >
          {t('Log out')}
        </button>
      </div>
    </AuthPage>
  )
}
