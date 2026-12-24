import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchImageHubFacets } from '../../../shared/api/hub'
import type { PhotoOrder } from '../../../shared/api/assets'
import MeaningSearchBar from '../../ai/MeaningSearchBar'
import { PHOTO_ORDERS, type PhotoFinder } from '../photoFinder'

const fieldClass =
  'h-11 w-full min-w-0 rounded-full border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] px-4 text-base lg:h-9 lg:text-[13px]'

const labelClass = 'mb-1.5 text-[12px] font-medium text-[var(--text-muted,#6B645B)]'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0">
      <span className={`${labelClass} block`}>{label}</span>
      {children}
    </label>
  )
}

/** Search, order, camera and lens for the photos of a project. */
export default function PhotoFinderFields({ finder }: { finder: PhotoFinder }) {
  const { projectId } = finder
  const { data: facets } = useQuery({
    queryKey: ['project-facets', projectId],
    queryFn: () => fetchImageHubFacets(projectId),
    enabled: Boolean(projectId),
  })
  const choices = [
    {
      label: 'Camera',
      all: 'All cameras',
      value: finder.camera,
      set: finder.setCamera,
      options: facets?.cameras ?? [],
    },
    {
      label: 'Lens',
      all: 'All lenses',
      value: finder.lens,
      set: finder.setLens,
      options: facets?.lenses ?? [],
    },
  ].filter((choice) => choice.options.length || choice.value)

  return (
    <>
      <div>
        {/* Next to fields with a label, the search needs one as well. */}
        <span aria-hidden className={`${labelClass} hidden short:block`}>
          Search
        </span>
        <input
          type="search"
          aria-label="Search photos"
          placeholder="Search name, camera, May 2024…"
          value={finder.search}
          onChange={(event) => finder.setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && finder.meaning.available) finder.meaning.ask()
          }}
          className={fieldClass}
        />
        <MeaningSearchBar meaning={finder.meaning} className="mt-1" />
        {finder.failed ? (
          <p role="alert" className="mt-2 text-[13px] text-[var(--danger,#C73A37)]">
            The search is not available right now, so it is not applied.
          </p>
        ) : null}
      </div>
      <div>
        <Field label="Order">
          <select
            value={finder.order}
            onChange={(event) => finder.setOrder(event.target.value as PhotoOrder)}
            className={fieldClass}
          >
            {PHOTO_ORDERS.map((order) => (
              <option key={order.value} value={order.value}>
                {order.label}
              </option>
            ))}
          </select>
        </Field>
        {finder.orderFailed ? (
          <p role="alert" className="mt-2 text-[13px] text-[var(--danger,#C73A37)]">
            The order could not be changed. Please try again.
          </p>
        ) : null}
      </div>
      {choices.length ? (
        <div className="grid grid-cols-2 gap-2 short:contents">
          {choices.map(({ label, all, value, set, options }) => (
            <Field key={label} label={label}>
              <select
                value={value}
                onChange={(event) => set(event.target.value)}
                className={fieldClass}
              >
                <option value="">{all}</option>
                {options.map((option) => (
                  <option key={option.name} value={option.name}>
                    {option.name} ({option.asset_count})
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      ) : null}
    </>
  )
}
