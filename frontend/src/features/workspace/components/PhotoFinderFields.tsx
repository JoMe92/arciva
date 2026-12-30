import { useQuery } from '@tanstack/react-query'
import { fetchImageHubFacets } from '../../../shared/api/hub'
import Field from '../../../components/Field'
import MeaningSearchBar from '../../ai/MeaningSearchBar'
import type { PhotoFinder } from '../photoFinder'
import { t } from '../../../shared/i18n'

/** Search, camera and lens for the photos of a project. */
export default function PhotoFinderFields({
  finder,
  focusSearch = false,
}: {
  finder: PhotoFinder
  /** Only the shortcut asks to type. A tap on Filters must leave the phone keyboard closed. */
  focusSearch?: boolean
}) {
  const { projectId } = finder
  const { data: facets } = useQuery({
    queryKey: ['project-facets', projectId],
    queryFn: () => fetchImageHubFacets({ projectId }),
    enabled: Boolean(projectId),
  })
  const choices = [
    {
      label: t('Camera'),
      all: t('All cameras'),
      value: finder.camera,
      set: finder.setCamera,
      options: facets?.cameras ?? [],
    },
    {
      label: t('Lens'),
      all: t('All lenses'),
      value: finder.lens,
      set: finder.setLens,
      options: facets?.lenses ?? [],
    },
  ].filter((choice) => choice.options.length || choice.value)

  return (
    <>
      <div>
        {/* Next to fields with a label, the search needs one as well. */}
        <span aria-hidden className="field-label mb-1 hidden short:block">
          {t('Search')}
        </span>
        <input
          type="search"
          autoFocus={focusSearch}
          title={t('Search photos (/)')}
          aria-label={t('Search photos')}
          placeholder={t('Search name, camera, May 2024…')}
          value={finder.search}
          onChange={(event) => finder.setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && finder.meaning.available) finder.meaning.ask()
          }}
          className="field field--search field--compact"
        />
        <MeaningSearchBar meaning={finder.meaning} className="mt-1" />
        {finder.failed ? (
          <p role="alert" className="field-error">
            {t('The search is not available right now, so it is not applied.')}
          </p>
        ) : null}
      </div>
      {choices.length ? (
        <div className="grid grid-cols-2 gap-2 short:contents">
          {choices.map(({ label, all, value, set, options }) => (
            <Field key={label} label={label}>
              {(field) => (
                <select
                  {...field}
                  value={value}
                  onChange={(event) => set(event.target.value)}
                  className="field field--compact"
                >
                  <option value="">{all}</option>
                  {options.map((option) => (
                    <option key={option.name} value={option.name}>
                      {option.name} ({option.asset_count})
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ))}
        </div>
      ) : null}
    </>
  )
}
