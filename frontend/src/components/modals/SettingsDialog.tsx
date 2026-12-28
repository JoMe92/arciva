import { Suspense, type ComponentProps } from 'react'
import { t } from '../../shared/i18n'
import { lazyFile } from '../lazyFile'
import DialogWaits from './DialogWaits'
import type Dialog from './GeneralSettingsDialog'
import type { SettingsSection } from '../../shared/api/agent'
import { setAgentSettings, useAgentSettings, useOwnSettings } from '../../features/agent/agentStore'

type DialogProps = ComponentProps<typeof Dialog>

const GeneralSettingsDialog = lazyFile<DialogProps>(
  () => import('./GeneralSettingsDialog'),
  ({ onClose }) => <DialogWaits title={t('Settings')} onClose={onClose} />
)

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
