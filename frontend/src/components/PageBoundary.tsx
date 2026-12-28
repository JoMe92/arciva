import type React from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import EmptyState from './EmptyState'
import ErrorBoundary from './ErrorBoundary'
import WarningIcon from '../shared/icons/WarningIcon'
import { t } from '../shared/i18n'

function PageFailed() {
  const navigate = useNavigate()
  const atStart = useLocation().pathname === '/'
  return (
    <main
      role="alert"
      className="app-screen flex items-center justify-center overflow-auto text-text"
    >
      <EmptyState
        icon={<WarningIcon />}
        title={t('This page could not be shown')}
        action={{ label: t('Reload'), onSelect: () => window.location.reload() }}
        secondAction={
          atStart ? undefined : { label: t('Go to the projects'), onSelect: () => navigate('/') }
        }
      >
        {t('Something in Arciva went wrong. What you had saved is still there.')}
      </EmptyState>
    </main>
  )
}

/** A mistake in one page does not take the others with it. */
export default function PageBoundary({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary resetKey={pathname} fallback={<PageFailed />}>
      {children}
    </ErrorBoundary>
  )
}
