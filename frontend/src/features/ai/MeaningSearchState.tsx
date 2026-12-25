import EmptyState from '../../components/EmptyState'
import { t } from '../../shared/i18n'
import { SparkIcon } from './SparkIcon'
import type { MeaningSearch } from './useMeaningSearch'

/**
 * Takes the place of the photos while the search by meaning has no answer. All photos would
 * look like its result.
 */
export default function MeaningSearchState({ meaning }: { meaning: MeaningSearch }) {
  const { pending, error, ask, leave } = meaning
  return (
    <div
      role={pending ? 'status' : 'alert'}
      className="flex h-full w-full items-center justify-center overflow-auto"
    >
      <EmptyState
        icon={<SparkIcon className={`text-ai ${pending ? 'animate-pulse' : ''}`} />}
        title={pending ? t('Looking for photos that fit…') : t('The search did not work')}
        action={pending ? undefined : { label: t('Try again'), onSelect: ask }}
        secondAction={{ label: pending ? t('Cancel') : t('Search for words'), onSelect: leave }}
      >
        {pending ? t('This can take a minute or two.') : error}
      </EmptyState>
    </div>
  )
}
