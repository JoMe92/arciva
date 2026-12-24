import { SparkIcon } from './SparkIcon'
import type { MeaningSearch } from './useMeaningSearch'

/** Below a search field: offers the search by meaning, and says how it went. */
export default function MeaningSearchBar({
  meaning,
  className = '',
}: {
  meaning: MeaningSearch
  className?: string
}) {
  const { active, available, pending, photos, error, unknown, ask, leave } = meaning
  if (!available && !active) return null
  const button = 'min-h-11 font-semibold underline underline-offset-4 lg:min-h-8'
  return (
    <div
      className={`flex flex-wrap items-center gap-x-3 text-[13px] text-[var(--ai,#2C5B58)] ${className}`}
    >
      {!active ? (
        <button
          type="button"
          onClick={ask}
          className="inline-flex min-h-11 items-center gap-1.5 font-semibold hover:underline lg:min-h-8"
        >
          <SparkIcon className="h-4 w-4" />
          Search by meaning
        </button>
      ) : (
        <>
          <span role="status" className="inline-flex min-h-11 items-center gap-1.5 lg:min-h-8">
            <SparkIcon className={`h-4 w-4 ${pending ? 'animate-pulse' : ''}`} />
            {pending
              ? 'Looking for photos that fit…'
              : error
                ? error
                : photos?.length
                  ? 'Best matches first'
                  : 'No photo fits.'}
          </span>
          {!pending && !error && unknown ? (
            <span className="text-text-muted">
              {unknown.toLocaleString('en')} {unknown === 1 ? 'photo is' : 'photos are'} not
              analyzed yet and cannot be found this way. Analyze them in Settings → AI.
            </span>
          ) : null}
          {error ? (
            <button type="button" onClick={ask} className={button}>
              Try again
            </button>
          ) : null}
          <button type="button" onClick={leave} className={button}>
            {pending ? 'Cancel' : 'Search for words'}
          </button>
        </>
      )}
    </div>
  )
}
