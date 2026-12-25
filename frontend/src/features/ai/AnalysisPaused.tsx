import { setAgentSettings } from '../agent/agentStore'
import { withReset } from './limitReset'
import { useAi } from './useAi'
import { t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'

/** In the library: says that photos wait for their analysis, and why. */
export default function AnalysisPaused({ className = '' }: { className?: string }) {
  const ai = useAi().data
  if (!ai?.enabled || !ai.problem || !ai.waiting) return null
  const one = ai.waiting === 1
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 text-[13px] text-[var(--warning-text,#92400E)] ${className}`}
    >
      <p role="status">
        {one
          ? t('{waiting} photo waits for the AI. {value}', {
              waiting: ai.waiting.toLocaleString(LOCALE),
              value: withReset(ai.problem, ai.resets_at),
            })
          : t('{waiting} photos wait for the AI. {value}', {
              waiting: ai.waiting.toLocaleString(LOCALE),
              value: withReset(ai.problem, ai.resets_at),
            })}
      </p>
      <button
        type="button"
        onClick={() => setAgentSettings(true, 'ai')}
        className="min-h-11 font-semibold underline underline-offset-4 lg:min-h-8"
      >
        {t('AI settings')}
      </button>
    </div>
  )
}
