import { useQuery } from '@tanstack/react-query'
import { fetchProcessingState, PROCESSING_KEY } from '../../../shared/api/processing'
import { t } from '../../../shared/i18n'

/** Says that photos wait for nothing, which otherwise looks like slow processing. */
export function ProcessingNotice() {
  const { data } = useQuery({ queryKey: PROCESSING_KEY, queryFn: fetchProcessingState })
  const isAway = data !== undefined && data.originals !== 'connected'
  if (data?.running !== false && !isAway) return null
  // Said for all pages at once.
  if (data?.originals === 'taken_over') return null
  return (
    <div
      role="status"
      className="safe-x flex shrink-0 items-center border-b border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] text-sm text-[var(--text,#1F1E1B)]"
    >
      <p className="px-4 py-2">
        <span className="font-semibold">{t('Photos are not being processed.')}</span>{' '}
        {isAway
          ? t(
              'The storage with the originals is not connected. Your photos are safe and continue once it is back.'
            )
          : t(
              'The worker of the server is not running. Your photos are safe and continue once it runs again.'
            )}
      </p>
    </div>
  )
}
