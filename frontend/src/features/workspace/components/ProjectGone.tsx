import { useNavigate } from 'react-router-dom'
import { AppHeader } from '../../../components/AppNav'
import EmptyState from '../../../components/EmptyState'
import WarningIcon from '../../../shared/icons/WarningIcon'
import { t } from '../../../shared/i18n'

/** An old link. A project without photos would look as if they were lost. */
export function ProjectGone() {
  const navigate = useNavigate()
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title={t('Project not found')} />
      <main className="safe-x flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="page m-auto" role="alert">
          <EmptyState
            icon={<WarningIcon />}
            title={t('This project does not exist')}
            action={{ label: t('Go to the projects'), onSelect: () => navigate('/') }}
            secondAction={{ label: t('Go to the library'), onSelect: () => navigate('/library') }}
          >
            {t(
              'It was deleted, or it belongs to another account. Photos of a deleted project are in the library or in the trash.'
            )}
          </EmptyState>
        </div>
      </main>
    </div>
  )
}
