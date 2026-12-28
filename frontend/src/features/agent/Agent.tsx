import { Suspense, useEffect } from 'react'
import { lazyFile } from '../../components/lazyFile'
import DialogWaits from '../../components/modals/DialogWaits'
import { isTyping } from '../../shared/keyboard'
import SettingsDialog from '../../components/modals/SettingsDialog'
import { SparkIcon } from '../ai/SparkIcon'
import { useAi } from '../ai/useAi'
import {
  isAgentOpen,
  setAgentOpen,
  setAgentSettings,
  setPointAt,
  useAgentNews,
  useAgentOpen,
  useAgentSettings,
  usePointAt,
} from './agentStore'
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
  return (
    <>
      {useAi().data?.enabled ? <EnabledAgent /> : null}
      {settings ? (
        <SettingsDialog section={settings.section} onClose={() => setAgentSettings(false)} />
      ) : null}
    </>
  )
}

/** A opens and closes the chat, also over a photo that fills the screen. */
function useAgentKey() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'a' || event.repeat) return
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      // A dialog wants an answer first, and in a menu a letter finds an entry.
      if (isTyping(event.target)) return
      if (document.querySelector('.dialog-backdrop, [role="menu"]')) return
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
  return (
    <Suspense fallback={null}>
      {open ? <AgentPanel /> : null}
      {steps ? <Pointer steps={steps} onEnd={() => setPointAt(null)} /> : null}
    </Suspense>
  )
}

const NEWS = { working: t('Assistant, working'), finished: t('Assistant, finished') }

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
  const open = useAgentOpen()
  const news = useAgentNews()
  const label = !open && news ? NEWS[news] : t('Assistant')
  const ai = useAi().data
  if (!ai?.enabled) {
    if (!ai?.installed || onPhoto) return null
    return (
      <button
        type="button"
        onClick={() => setAgentSettings(true, 'ai')}
        aria-label={t('Set up the assistant')}
        title={t('Set up the assistant')}
        className={compact ? 'icon-button' : 'btn btn--secondary btn--compact'}
      >
        <SparkIcon className={compact ? 'h-5 w-5' : 'h-4 w-4'} />
        {compact ? null : t('Assistant')}
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={() => setAgentOpen(!open)}
      aria-expanded={open}
      aria-label={label}
      title={`${label} (A)`}
      className={
        onPhoto
          ? `btn btn--photo relative ${compact ? 'w-control px-0' : ''}`
          : compact
            ? 'icon-button relative text-[var(--ai,#2C5B58)]'
            : `relative inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium text-[var(--ai,#2C5B58)] hover:border-[var(--ai,#2C5B58)] ${
                open ? 'border-[var(--ai,#2C5B58)]' : 'border-[var(--border,#E1D3B9)]'
              }`
      }
    >
      <SparkIcon className={compact ? 'h-5 w-5' : 'h-4 w-4'} />
      {compact ? null : t('Assistant')}
      {!open && news ? (
        <span
          aria-hidden="true"
          className={`absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-[var(--ai,#2C5B58)] ring-2 ring-[var(--surface,#FFFFFF)] lg:-right-0.5 lg:-top-0.5 ${
            news === 'working' ? 'agent-thinking' : ''
          }`}
        />
      ) : null}
    </button>
  )
}
