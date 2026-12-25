import { SparkIcon } from '../ai/SparkIcon'
import { useAi } from '../ai/useAi'
import { askInAgent } from './agentStore'
import { t } from '../../shared/i18n'

/** The way to the assistant on pages where most tasks begin. */
export default function AskBar({ className = '' }: { className?: string }) {
  if (!useAi().data?.enabled) return null
  return (
    <button
      type="button"
      onClick={() => askInAgent()}
      className={`flex h-12 w-full max-w-2xl items-center gap-3 rounded-full border border-[var(--border-strong,#C8BFAF)] bg-[var(--surface,#FFFFFF)] px-4 text-left text-[14px] text-[var(--text-muted,#6B645B)] hover:border-[var(--ai,#2C5B58)] ${className}`}
    >
      <SparkIcon className="h-4 w-4 flex-shrink-0 text-[var(--ai,#2C5B58)]" />
      <span className="truncate">{t('Ask something or hand over a task…')}</span>
    </button>
  )
}
