import { useNavigate } from 'react-router-dom'
import { AppHeader } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import { CloudIcon } from '../shared/icons/CloudIcon'
import { t } from '../shared/i18n'

/** An address that a phone without a server cannot show. */
export default function OnlyWithServer() {
  const navigate = useNavigate()
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Only with a server')} />
      <main className="safe-x flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="page m-auto">
          <EmptyState
            icon={<CloudIcon />}
            title={t('This page needs a server')}
            action={{ label: t('Go to the library'), onSelect: () => navigate('/library') }}
            secondAction={{ label: t('Go to the projects'), onSelect: () => navigate('/') }}
          >
            {t('You use Arciva only on this phone. Your photos are not affected.')}
          </EmptyState>
        </div>
      </main>
    </div>
  )
}
