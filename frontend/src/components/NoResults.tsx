import { t } from '../shared/i18n'

type Results = { onReset: () => void } & (
  | { projects: true; message?: never; incomplete?: never; onSearchMeaning?: never }
  | { message: string; projects?: never; incomplete?: never; onSearchMeaning?: never }
  | {
      projects?: false
      message?: never
      /** Matching photos may still come. */
      incomplete?: boolean
      /** Only when the words can also be used to find what the photos show. */
      onSearchMeaning?: () => void
    }
)

/** What the current search or filters leave out. The collection itself may be full. */
export default function NoResults({
  projects,
  message,
  incomplete,
  onReset,
  onSearchMeaning,
}: Results) {
  return (
    <div className="m-auto flex w-full max-w-md shrink-0 flex-col items-center gap-3 p-4 text-center short:py-2 large-letters:px-1">
      <div role="status" aria-atomic="true" className="space-y-2">
        <h2 className="text-headline">
          {message ?? (incomplete ? t('No matches so far') : t('No matches'))}
        </h2>
        {message ? null : (
          <p className="text-footnote text-text-muted">
            {projects
              ? t('No projects match your current filters.')
              : incomplete
                ? t(
                    'Not all photos are loaded yet. Matching photos appear here as soon as they are.'
                  )
                : onSearchMeaning
                  ? t(
                      'No photo has these words. The search by meaning looks at what the photos show.'
                    )
                  : t('No photos match the search and filters.')}
          </p>
        )}
      </div>
      {onSearchMeaning && !incomplete ? (
        <button type="button" onClick={onSearchMeaning} className="btn btn--primary">
          {t('Search by meaning')}
        </button>
      ) : null}
      <button type="button" onClick={onReset} className="btn btn--plain">
        {t('Clear filters')}
      </button>
    </div>
  )
}
