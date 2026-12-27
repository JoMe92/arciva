import LoadFailed from '../../components/LoadFailed'
import { useQuery } from '@tanstack/react-query'
import { getOpinion, type AiWorth, type DiscardReason } from '../../shared/api/ai'
import { CloseIcon } from '../workspace/components/icons'
import { SparkIcon } from './SparkIcon'
import { t } from '../../shared/i18n'

type Marked = {
  aiDiscard?: boolean
  rating?: number | null
  picked?: boolean
  rejected?: boolean
}

/** Like the suggested stars, it ends once the user has decided. Lists may not know it yet. */
export const openDiscard = ({ aiDiscard, rating, picked, rejected }: Marked): boolean =>
  Boolean(aiDiscard && !rating && !picked && !rejected)

/** The suggested X. That of the user has no border and no spark. */
export function DiscardBadge({ onPhoto = false }: { onPhoto?: boolean }) {
  const label = t('AI suggests to delete it')
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={`inline-flex items-center gap-0.5 rounded-full border border-dashed px-1 py-0.5 ${
        onPhoto ? 'border-current text-on-photo' : 'border-ai text-ai'
      }`}
    >
      <SparkIcon className="h-2.5 w-2.5" />
      <CloseIcon className="h-2.5 w-2.5" />
    </span>
  )
}

export function PhotoDiscard({ photo, onPhoto }: { photo: Marked; onPhoto?: boolean }) {
  return openDiscard(photo) ? <DiscardBadge onPhoto={onPhoto} /> : null
}

const REASONS: Record<DiscardReason, string> = {
  accident: t('Probably taken by accident'),
  outdated: t('Probably out of date'),
  'short-lived': t('Was only needed for a short time'),
  'no-content': t('Nothing of your own in it'),
}

const reasonOf = ({ reason }: AiWorth) =>
  REASONS[reason as DiscardReason] ?? t('You will hardly miss it')

/** Why the AI suggests to delete a photo, and the way to end that. */
export function DiscardNote({
  assetId,
  onKeep,
  onPhoto = false,
}: {
  assetId: string
  /** Without it, the buttons are somewhere else. */
  onKeep?: () => void
  /** Below a photo on a dark ground instead of on the page. */
  onPhoto?: boolean
}) {
  const { data, error, refetch } = useQuery({
    // The same answer as for the reasons of the stars, and refreshed together with it.
    queryKey: ['ai-suggestions', 'opinion', assetId],
    queryFn: () => getOpinion(assetId),
    retry: false,
  })
  const worth = data?.worth
  return (
    <div
      role="group"
      aria-label={t('AI suggests to delete it')}
      className={`flex items-center gap-3 rounded-card border border-dashed px-3 py-2 text-footnote ${
        onPhoto ? 'border-current text-on-photo' : 'border-ai text-text'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-semibold">
          <SparkIcon className={`h-4 w-4 flex-shrink-0 ${onPhoto ? '' : 'text-ai'}`} />
          {worth ? reasonOf(worth) : t('AI suggests to delete it')}
        </p>
        {worth?.sentence ? <p>{worth.sentence}</p> : null}
        {error ? (
          <LoadFailed onRetry={refetch}>{t('The reasons could not be loaded.')}</LoadFailed>
        ) : null}
      </div>
      {onKeep ? (
        <button
          type="button"
          onClick={onKeep}
          title={t('Arciva does not suggest to delete it any more.')}
          className={`btn flex-shrink-0 ${onPhoto ? 'btn--photo' : 'btn--secondary btn--compact'}`}
        >
          {t('Keep')}
        </button>
      ) : null}
    </div>
  )
}
