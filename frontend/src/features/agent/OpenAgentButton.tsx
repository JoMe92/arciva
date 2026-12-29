import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { t } from '../../shared/i18n'
import { AiMark } from '../ai/AiMark'
import {
  setAgentOpen,
  setAgentSettings,
  useAgentNews,
  useAgentOpen,
  useAgentReady,
} from './agentStore'

/** The same space for the chat and its setup, even before the account status arrives. */
export default function OpenAgentButton({
  action,
  compact = false,
  onPhoto = false,
}: {
  action: 'chat' | 'setup' | null
  /** Only the icon, where there is no room for the word. */
  compact?: boolean
  /** On top of a photo instead of the page. */
  onPhoto?: boolean
}) {
  const open = useAgentOpen()
  const news = useAgentNews()
  const size = onPhoto
    ? `btn btn--photo ${compact ? 'w-control px-0' : ''}`
    : compact
      ? 'icon-button'
      : 'btn btn--secondary btn--compact gap-1.5 px-3 font-medium'
  const content = (
    <>
      <AiMark className={compact ? 'h-5 w-5' : 'h-4 w-4'} />
      {compact ? null : t('Assistant')}
    </>
  )
  if (!action) {
    // Alone over a full-screen photo, it displaces nothing and must leave the photo in reach.
    return (
      <span aria-hidden="true" className={`${size} invisible pointer-events-none only:hidden`}>
        {content}
      </span>
    )
  }
  if (action === 'setup') {
    return (
      <button
        type="button"
        onClick={() => setAgentSettings(true, 'ai')}
        aria-label={t('Set up the assistant')}
        title={t('Set up the assistant')}
        className={size}
      >
        {content}
      </button>
    )
  }
  const said = news === 'working' ? t('Assistant, working') : t('Assistant, finished')
  const label = !open && news ? said : t('Assistant')
  return (
    <button
      type="button"
      onClick={() => setAgentOpen(!open)}
      aria-expanded={open}
      aria-label={label}
      title={`${label} (A)`}
      className={`${size} relative ${onPhoto ? '' : 'text-ai hover:border-ai aria-expanded:border-ai'}`}
    >
      {content}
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
  return <OpenAgentButton action={ready ? 'chat' : null} compact={compact || open} />
}
