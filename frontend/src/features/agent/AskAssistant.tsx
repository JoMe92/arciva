import { t } from '../../shared/i18n'
import { useTopDialog } from '../../shared/openDialogs'
import { SparkIcon } from '../ai/SparkIcon'
import { askInAgent, useAgentReady } from './agentStore'
import { withoutSecrets } from './whatIsOpen'

/** As much of a message as a request should repeat. */
const MAX_CHARACTERS = 500

/**
 * Below a message about a failure: opens the chat with a question about it, which the user sends.
 * Shows nothing without a message, and while the AI functions are switched off.
 */
export default function AskAssistant({ about }: { about: string | null | undefined }) {
  const ready = useAgentReady()
  const covered = useTopDialog()?.question
  if (!ready || covered || !about) return null
  const ask = () => {
    const problem = withoutSecrets(about).slice(0, MAX_CHARACTERS)
    askInAgent(t('Arciva says: “{problem}” What does this mean, and what can I do?', { problem }))
  }
  return (
    <button type="button" onClick={ask} className="btn btn--plain btn--compact">
      <SparkIcon className="h-4 w-4 text-ai" />
      {t('Ask the assistant')}
    </button>
  )
}
