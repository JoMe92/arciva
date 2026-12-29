import { Suspense, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { lazyFile } from '../../components/lazyFile'
import DialogWaits from '../../components/modals/DialogWaits'
import { isTyping } from '../../shared/keyboard'
import { topDialog } from '../../shared/openDialogs'
import SettingsDialog from '../../components/modals/SettingsDialog'
import { AiMark } from '../ai/AiMark'
import { useAi } from '../ai/useAi'
import {
  isAgentOpen,
  setAgentOpen,
  setAgentReady,
  setAgentSettings,
  setPointAt,
  useAgentOpen,
  useAgentSettings,
  useOtherSettings,
  usePointAt,
} from './agentStore'
import OpenAgentButton from './OpenAgentButton'
import Pointer from './Pointer'
import { useFollowAgent } from './useAgent'
import { t } from '../../shared/i18n'

const AgentPanel = lazyFile(
  () => import('./AgentPanel'),
  () => <DialogWaits title={t('Assistant')} onClose={() => setAgentOpen(false)} />
)

/** The chat beside every page, as soon as somebody opens it. */
export default function Agent() {
  const settings = useAgentSettings()
  const others = useOtherSettings()
  return (
    <>
      {useAi().data?.enabled ? <EnabledAgent /> : null}
      {/* At the end of the page, so that it lies over another dialog, which stays as it is. */}
      {settings && !others
        ? createPortal(
            <SettingsDialog byAssistant onClose={() => setAgentSettings(false)} />,
            document.body
          )
        : null}
    </>
  )
}

/** A view over the page that has no room for the chat, such as the preview of a film. */
const ALONE =
  '[aria-modal="true"]:not(.agent-panel, .beside-assistant, [data-assistant="beside"] > *)'

/** Whether something wants an answer first, or could not be seen together with the chat. */
const isBlocked = () =>
  // In a menu, a letter finds an entry.
  Boolean(topDialog()?.question || document.querySelector(`[role="menu"], ${ALONE}`))

/** A opens and closes the chat, also over a photo that fills the screen, and beside a dialog. */
function useAgentKey() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'a' || event.repeat) return
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (isTyping(event.target) || isBlocked()) return
      event.preventDefault()
      event.stopPropagation()
      setAgentOpen(!isAgentOpen())
    }
    // Views over the page keep the keys to themselves, so this has to come before them.
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])
}

function EnabledAgent() {
  const open = useAgentOpen()
  const steps = usePointAt()
  useFollowAgent(open)
  useAgentKey()
  useEffect(() => {
    setAgentReady(true)
    return () => setAgentReady(false)
  }, [])
  return (
    <Suspense fallback={null}>
      {open ? <AgentPanel /> : null}
      {steps ? <Pointer steps={steps} onEnd={() => setPointAt(null)} /> : null}
    </Suspense>
  )
}

/** Opens the chat, or the settings if the AI functions are installed but not switched on. */
export function AgentButton({
  compact = false,
  onPhoto = false,
}: {
  /** Only the icon, where there is no room for the word. */
  compact?: boolean
  /** On top of a photo instead of the page. */
  onPhoto?: boolean
}) {
  const ai = useAi().data
  if (!ai?.enabled) {
    if (onPhoto || !(ai?.installed || ai?.programs?.some((program) => program.installed)))
      return null
    return (
      <button
        type="button"
        onClick={() => setAgentSettings(true, 'ai')}
        aria-label={t('Set up the assistant')}
        title={t('Set up the assistant')}
        className={compact ? 'icon-button' : 'btn btn--secondary btn--compact'}
      >
        <AiMark className={compact ? 'h-5 w-5' : 'h-4 w-4'} />
        {compact ? null : t('Assistant')}
      </button>
    )
  }
  return <OpenAgentButton compact={compact} onPhoto={onPhoto} />
}
