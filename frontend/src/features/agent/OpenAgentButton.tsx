import { useCompactLayout } from '../../shared/hooks/useCompactLayout'
import { t } from '../../shared/i18n'
import { AiMark } from '../ai/AiMark'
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
  const normal = compact ? 'icon-button' : 'btn btn--secondary btn--compact px-3'
  const photo = compact ? 'icon-button icon-button--photo' : 'btn btn--photo'
  return (
    <button
      type="button"
      onClick={() => setAgentOpen(!open)}
      aria-expanded={open}
      aria-label={label}
      title={`${label} (A)`}
      className={`relative ${onPhoto ? photo : `${normal} text-ai hover:border-ai aria-expanded:border-ai`}`}
    >
      <AiMark className={compact ? 'h-5 w-5' : 'h-4 w-4'} />
      {compact ? null : t('Assistant')}
      {!open && news ? (
        <span
          aria-hidden="true"
          className={`absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-ai ring-2 ring-surface lg:-right-0.5 lg:-top-0.5 ${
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
