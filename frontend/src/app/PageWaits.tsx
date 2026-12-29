import { AppHeader, BottomNav } from '../components/AppNav'
import NoConnection from '../components/NoConnection'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'

/** Stands for a page whose code is not here yet, with the way to the pages that are. */
export default function PageWaits() {
  const { compact } = useCompactLayout()
  return (
    <div className="app-screen flex flex-col bg-surface-subtle text-text">
      <AppHeader title="Arciva" />
      <main className="safe-x flex min-h-0 flex-1 overflow-y-auto p-6">
        <NoConnection />
      </main>
      {compact ? <BottomNav /> : null}
    </div>
  )
}
