import { lazy, Suspense } from 'react'

const GeneralSettingsDialog = lazy(() => import('./GeneralSettingsDialog'))

/** The settings, whose many pages are only loaded when somebody opens them. */
export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Suspense fallback={null}>
      <GeneralSettingsDialog open onClose={onClose} />
    </Suspense>
  )
}
