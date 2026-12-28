import { lazy, Suspense } from 'react'
import type { SettingsSection } from '../../shared/api/agent'
import { setAgentSettings, useAgentSettings, useOwnSettings } from '../../features/agent/agentStore'

const GeneralSettingsDialog = lazy(() => import('./GeneralSettingsDialog'))

/** The settings, whose many pages are only loaded when somebody opens them. */
export default function SettingsDialog({
  section,
  onClose,
  byAssistant = false,
}: {
  /** Where to begin, for buttons that lead to one setting. */
  section?: SettingsSection
  onClose: () => void
  /** Those that the assistant opens itself. In all others, it leads to a part of them. */
  byAssistant?: boolean
}) {
  const asked = useAgentSettings()
  useOwnSettings(!byAssistant)
  return (
    <Suspense fallback={null}>
      <GeneralSettingsDialog
        open
        section={asked?.section ?? section}
        request={asked}
        onClose={() => {
          if (asked) setAgentSettings(false)
          onClose()
        }}
      />
    </Suspense>
  )
}
