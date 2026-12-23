import { Suspense, lazy } from 'react'
import { SparkIcon } from '../ai/SparkIcon'
import { useAi } from '../ai/useAi'
import {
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
  return useAi().data?.enabled ? <EnabledAgent /> : null
}

function EnabledAgent() {
  const open = useAgentOpen()
  const settings = useAgentSettings()
  const steps = usePointAt()
  useFollowAgent(open)
  return (
    <Suspense fallback={null}>
      {open ? <AgentPanel /> : null}
      {settings ? <Settings open onClose={() => setAgentSettings(false)} /> : null}
      {steps ? <Pointer steps={steps} onEnd={() => setPointAt(null)} /> : null}
    </Suspense>
  )
}

const NEWS = { working: 'Assistant, working', finished: 'Assistant, finished' }

/** Only for users who have switched on the AI functions. */
export function AgentButton({ compact = false }: { compact?: boolean }) {
  const open = useAgentOpen()
  const news = useAgentNews()
  const label = !open && news ? NEWS[news] : 'Assistant'
  if (!useAi().data?.enabled) return null
  return (
    <button
      type="button"
      onClick={() => setAgentOpen(!open)}
      aria-expanded={open}
      aria-label={label}
      title={label}
      className={
        compact
          ? 'icon-button relative text-[var(--ai,#2C5B58)]'
          : `relative inline-flex h-9 flex-shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium text-[var(--ai,#2C5B58)] hover:border-[var(--ai,#2C5B58)] ${
              open ? 'border-[var(--ai,#2C5B58)]' : 'border-[var(--border,#E1D3B9)]'
            }`
      }
    >
      <SparkIcon className={compact ? 'h-5 w-5' : 'h-4 w-4'} />
      {compact ? null : 'Assistant'}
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
