import { useNavigate } from 'react-router-dom'
import { AppHeader } from '../components/AppNav'
import EmptyState from '../components/EmptyState'
import PageTitle from '../components/PageTitle'
import WarningIcon from '../shared/icons/WarningIcon'
import { t } from '../shared/i18n'

/** An old or mistyped address. Going to the projects without a word would look like an error. */
export default function NotFound() {
  const navigate = useNavigate()
  const title = t('Page not found')
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={title} />
      <main className="safe-x flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="page m-auto">
          <PageTitle className="sr-only">{title}</PageTitle>
          <EmptyState
            icon={<WarningIcon />}
            title={t('This page does not exist')}
            action={{ label: t('Go to the projects'), onSelect: () => navigate('/') }}
            secondAction={{ label: t('Go to the library'), onSelect: () => navigate('/library') }}
          >
            {t('The address may be old or mistyped. Your photos are not affected.')}
          </EmptyState>
        </div>
      </main>
    </div>
  )
}
