import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { MetadataState } from '../../shared/api/assets'
import { getOpinion, judgeAgain, type AiState } from '../../shared/api/ai'
import { ChevronRightIcon } from '../workspace/components/icons'
import { askInAgent } from '../agent/agentStore'
import { SparkIcon } from './SparkIcon'
import { AI_KEY, useAi } from './useAi'
import { count, t } from '../../shared/i18n'
import { LOCALE } from '../../shared/language'

const muted = 'text-[var(--text-muted,#6B645B)]'
const NAMES = { technique: t('Technique'), composition: t('Composition'), subject: t('Subject') }

const GIVEN_BY = {
  ai: t('Your stars are the suggestion of the AI, which was accepted.'),
  assistant: t('The assistant gave these stars.'),
}

/** What the suggested rating of a photo is based on, and who gave the stars it has. */
export default function RatingReasons({
  assetId,
  basis,
}: {
  assetId: string
  basis?: MetadataState['rating_basis']
}) {
  const ai = useAi().data
  const client = useQueryClient()
  const { data: opinion, error } = useQuery({
    // Is refreshed together with the suggestions.
    queryKey: ['ai-suggestions', 'opinion', assetId],
    queryFn: () => getOpinion(assetId),
    retry: false,
  })
  const again = useMutation({
    mutationFn: () => judgeAgain([assetId]),
    onSuccess: (next: AiState) => client.setQueryData(AI_KEY, next),
  })
  if (error) {
    return (
      <p role="alert" className={`text-[13px] ${muted}`}>
        {t('The reasons could not be loaded.')}
      </p>
    )
  }
  if (!opinion) return null
  const explained = opinion.parts.some(({ reason }) => reason)

  return (
    <details className="group rounded-2xl border border-[var(--border,#E1D3B9)] text-[13px]">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-[14px] font-semibold">
        <SparkIcon className="h-4 w-4 flex-shrink-0 text-[var(--ai,#2C5B58)]" />
        <span className="min-w-0 flex-1">
          {count(opinion.rating, 'Why {n} star?', 'Why {n} stars?')}
        </span>
        <span className={`text-[13px] font-normal tabular-nums ${muted}`}>
          {t('{score} of 100', { score: opinion.score })}
        </span>
        <ChevronRightIcon
          className="h-4 w-4 transition-transform group-open:rotate-90"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-3 px-3 pb-3">
        {basis ? (
          <p className={muted}>
            {GIVEN_BY[basis.by]}
            {basis.by === 'assistant' && basis.reason ? ` ${basis.reason}` : ''}
          </p>
        ) : null}
        {opinion.intent ? <p>{opinion.intent}</p> : null}
        <dl className="space-y-2">
          {opinion.parts.map(({ name, score, weight, reason }) => (
            <div key={name}>
              <dt className="flex justify-between gap-2 font-semibold">
                {NAMES[name]}
                <span
                  className={`font-normal tabular-nums ${muted}`}
                  title={t('Counts {value} % of the score', { value: Math.round(weight * 100) })}
                >
                  {score}
                </span>
              </dt>
              {reason ? <dd className={muted}>{reason}</dd> : null}
            </div>
          ))}
        </dl>
        {opinion.improve.length ? (
          <div>
            <p className="font-semibold">{t('Could make it better')}</p>
            <ul className={`list-disc pl-4 ${muted}`}>
              {opinion.improve.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {explained ? null : (
          <p className={muted}>{t('An earlier version judged this photo and kept no reasons.')}</p>
        )}
        {again.error ? (
          <p role="alert" className="text-[var(--danger,#C73A37)]">
            {again.error.message}
          </p>
        ) : null}
        {ai?.enabled ? (
          <div className="flex flex-wrap gap-2">
            {explained ? (
              <button
                type="button"
                className="btn btn--secondary btn--compact"
                onClick={() =>
                  askInAgent(
                    opinion.improve.length
                      ? t('Improve this photo as the AI suggests')
                      : t('Tell me more about the rating of this photo')
                  )
                }
              >
                {t('Ask the assistant')}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn--plain btn--compact"
              disabled={again.isPending || again.isSuccess}
              title={t('Sends the photo to {company} once more. Your own stars stay.', {
                company: ai.company,
              })}
              onClick={() => again.mutate()}
            >
              {again.isSuccess ? t('Is judged again…') : t('Judge again')}
            </button>
          </div>
        ) : null}
        {opinion.judge ? (
          <p className={`text-[12px] ${muted}`}>
            {opinion.judged_at
              ? t('Judged by {judge} on {value}. Only a suggestion: your own rating counts.', {
                  judge: opinion.judge,
                  value: new Date(opinion.judged_at).toLocaleDateString(LOCALE, {
                    dateStyle: 'medium',
                  }),
                })
              : t('Judged by {judge}. Only a suggestion: your own rating counts.', {
                  judge: opinion.judge,
                })}
          </p>
        ) : null}
      </div>
    </details>
  )
}
