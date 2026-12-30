import { t } from '../shared/i18n'

/** In place of the photos when the filters hide all of them. */
export default function NoResults({
  incomplete = false,
  message,
  onReset,
  onSearchMeaning,
}: {
  /** Matching photos may still come. */
  incomplete?: boolean
  /** When one filter alone explains why there are no matches. */
  message?: string
  onReset: () => void
  /** Only while words were searched, and photos can be found by what they show. */
  onSearchMeaning?: () => void
}) {
  return (
    <div className={`grid place-items-center text-center ${message ? 'py-4' : 'h-[60vh]'}`}>
      <div className="inline-flex flex-col items-center gap-3 rounded-card border border-border bg-surface p-6">
        {message ? (
          <p className="text-headline">{message}</p>
        ) : (
          <>
            <div className="text-headline">
              {incomplete ? t('No matches so far') : t('No matches')}
            </div>
            <div className="max-w-[420px] text-footnote text-text-muted">
              {incomplete
                ? t(
                    'Not all photos are loaded yet. Matching photos appear here as soon as they are.'
                  )
                : onSearchMeaning
                  ? t(
                      'No photo has these words. The search by meaning looks at what the photos show.'
                    )
                  : t('No photos match the search and filters.')}
            </div>
          </>
        )}
        {onSearchMeaning && !incomplete ? (
          <button type="button" onClick={onSearchMeaning} className="btn btn--primary">
            {t('Search by meaning')}
          </button>
        ) : null}
        <button type="button" onClick={onReset} className="btn btn--plain">
          {t('Clear filters')}
        </button>
      </div>
    </div>
  )
}
