import { Suspense, lazy, useEffect } from 'react'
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

const AgentPanel = lazy(() => import('./AgentPanel'))
const Settings = lazy(() => import('../../components/modals/GeneralSettingsDialog'))

/** The chat beside every page, as soon as somebody opens it. */
export default function Agent() {
  const settings = useAgentSettings()
  return (
    <>
      {useAi().data?.enabled ? <EnabledAgent /> : null}
      {settings ? (
        <Suspense fallback={null}>
          <Settings open onClose={() => setAgentSettings(false)} />
        </Suspense>
      ) : null}
    </>
  )
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches('textarea, select, input:not([type="range"], [type="checkbox"])'))

/** A opens and closes the chat, also over a photo that fills the screen. */
function useAgentKey() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'a' || event.repeat) return
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      // A dialog wants an answer first.
      if (isTyping(event.target) || document.querySelector('.dialog-backdrop')) return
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

const NEWS = { working: 'Assistant, working', finished: 'Assistant, finished' }

/** Opens the chat, or the settings if the AI functions are installed but not switched on. */
export function AgentButton({
  compact = false,
  onPhoto = false,
}: {
  compact?: boolean
  /** On top of a photo instead of the page. */
  onPhoto?: boolean
}) {
  const open = useAgentOpen()
  const news = useAgentNews()
  const label = !open && news ? NEWS[news] : 'Assistant'
  const ai = useAi().data
  if (!ai?.enabled) {
    if (!ai?.installed || onPhoto) return null
    return (
      <button
        type="button"
        onClick={() => setAgentSettings(true)}
        aria-label="Set up the assistant"
        title="Set up the assistant"
        className="icon-button text-[var(--text-muted,#6B645B)]"
      >
        <SparkIcon className="h-5 w-5" />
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
          ? 'btn btn--photo relative w-control flex-shrink-0 px-0'
          : compact
            ? 'icon-button relative text-[var(--ai,#2C5B58)]'
            : `relative inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium text-[var(--ai,#2C5B58)] hover:border-[var(--ai,#2C5B58)] ${
                open ? 'border-[var(--ai,#2C5B58)]' : 'border-[var(--border,#E1D3B9)]'
              }`
      }
    >
      <SparkIcon className={compact || onPhoto ? 'h-5 w-5' : 'h-4 w-4'} />
      {compact || onPhoto ? null : 'Assistant'}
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
