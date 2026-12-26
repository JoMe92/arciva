import { SparkIcon } from './SparkIcon'
import type { MeaningSearch } from './useMeaningSearch'
import { count, t } from '../../shared/i18n'

/** Below a search field: offers the search by meaning, and says how it went. */
export default function MeaningSearchBar({
  meaning,
  className = '',
}: {
  meaning: MeaningSearch
  className?: string
}) {
  const { active, available, pending, photos, error, unknown, ask, leave } = meaning
  const { conditions, more, problem, takeBack } = meaning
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
          {t('Search by meaning')}
          <kbd
            aria-hidden="true"
            className="rounded border border-border px-1 font-sans text-caption font-normal text-text-muted pointer-coarse:hidden"
          >
            {t('Enter', undefined, 'key')}
          </kbd>
        </button>
      ) : (
        <>
          <span role="status" className="inline-flex min-h-11 items-center gap-1.5 lg:min-h-8">
            <SparkIcon className={`h-4 w-4 ${pending ? 'animate-pulse' : ''}`} />
            {pending
              ? t('Looking for photos that fit…')
              : error
                ? error
                : photos?.length
                  ? t('Best matches first')
                  : t('No photo fits.')}
          </span>
          {error
            ? null
            : conditions.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  disabled={pending}
                  aria-label={t('Search without: {label}', { label })}
                  title={t('Search without: {label}', { label })}
                  onClick={() => takeBack(id)}
                  className="btn btn--secondary btn--compact whitespace-nowrap"
                >
                  <span className="max-w-48 truncate">{label}</span>
                  <span aria-hidden="true">×</span>
                </button>
              ))}
          {!pending && more ? (
            <span className="text-text-muted">
              {count(
                more,
                '{n} older photo fits as well. The filters show all of them.',
                '{n} older photos fit as well. The filters show all of them.'
              )}
            </span>
          ) : null}
          {!pending && problem ? (
            <span className="text-text-muted">
              {t('{problem} These photos were found by what they look like.', { problem })}
            </span>
          ) : null}
          {!pending && !error && unknown ? (
            <span className="text-text-muted">
              {count(
                unknown,
                '{n} photo is not analyzed yet and cannot be found this way. Analyze them in Settings.',
                '{n} photos are not analyzed yet and cannot be found this way. Analyze them in Settings.'
              )}
            </span>
          ) : null}
          {error || (problem && !pending) ? (
            <button type="button" onClick={ask} className="btn btn--secondary btn--compact">
              {t('Try again')}
            </button>
          ) : null}
          <button type="button" onClick={leave} className={button}>
            {pending ? t('Cancel') : t('Search for words')}
          </button>
        </>
      )}
    </div>
  )
}
