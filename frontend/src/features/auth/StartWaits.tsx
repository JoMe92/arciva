import EmptyState from '../../components/EmptyState'
import NoConnection from '../../components/NoConnection'
import WarningIcon from '../../shared/icons/WarningIcon'
import { t } from '../../shared/i18n'
import type { AuthContextValue } from './AuthContext'
import LibrarySwitch from '../phone/LibrarySwitch'
import AuthPage from './AuthPage'
import ChangeServer from './ChangeServer'

/**
 * Arciva starts, but the server does not say who is logged in. It shows nothing of an account, and
 * no login either, which would look as if the session were over. It goes on by itself.
 */
export default function StartWaits({ for: missing }: { for: AuthContextValue['waitsFor'] }) {
  return (
    <AuthPage>
      <div className="w-full max-w-md rounded-3xl border border-border bg-surface p-2">
        {missing === 'server' ? (
          <div role="status">
            <EmptyState icon={<WarningIcon />} title={t('The server has a problem')}>
              {t('Nothing is lost. Arciva goes on by itself as soon as the server answers again.')}
            </EmptyState>
          </div>
        ) : (
          <NoConnection />
        )}
        <LibrarySwitch atLogin />
        <ChangeServer />
      </div>
    </AuthPage>
  )
}
