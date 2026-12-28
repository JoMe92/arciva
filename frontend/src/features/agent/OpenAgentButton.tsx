import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { t } from '../../shared/i18n'
import { SparkIcon } from '../ai/SparkIcon'
import { setAgentOpen, useAgentNews, useAgentOpen, useAgentReady } from './agentStore'

/** Opens and closes the chat, once the AI functions are switched on. */
export default function OpenAgentButton({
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
  const said = news === 'working' ? t('Assistant, working') : t('Assistant, finished')
  const label = !open && news ? said : t('Assistant')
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

/** In the header of every dialog. Beside the chat, there is no room for the word. */
export function DialogAgentButton() {
  const ready = useAgentReady()
  const open = useAgentOpen()
  const { compact } = useCompactLayout()
  return ready ? <OpenAgentButton compact={compact || open} /> : null
}
