import Field from '../../components/Field'
import { useMemo, useState } from 'react'
import { OverlayDialog } from '../workspace/components/Common'
import type { Project } from './types'
import { unique } from './utils'
import { MONTHS, type ProjectFilterValues } from './filters'
import { count, t } from '../../shared/i18n'

/** More tags than this need a search. */
const MANY_TAGS = 12

const yearsOf = (projects: Project[]) =>
  [
    ...new Set(
      projects.flatMap(({ createdAt }) => {
        const year = createdAt ? new Date(createdAt).getFullYear() : Number.NaN
        return Number.isNaN(year) ? [] : [year]
      })
    ),
  ].sort((a, b) => b - a)

/** Client, date and tags of the projects. A sheet on phones, below its button elsewhere. */
export default function ProjectFilters({
  id,
  projects,
  value,
  onChange,
  onClear,
  shown,
  anchorRect,
  onClose,
}: {
  id: string
  /** Those to choose from, not only those that fit. */
  projects: Project[]
  value: ProjectFilterValues
  onChange: (patch: Partial<ProjectFilterValues>) => void
  onClear: () => void
  /** How many projects fit at the moment. */
  shown: number
  anchorRect?: DOMRect | null
  onClose: () => void
}) {
  const clients = useMemo(() => unique(projects.map(({ client }) => client)), [projects])
  const years = useMemo(() => yearsOf(projects), [projects])
  const allTags = useMemo(() => unique(projects.flatMap(({ tags }) => tags ?? [])), [projects])
  const [wanted, setWanted] = useState('')
  const { client, year, month, tags } = value
  const needle = wanted.trim().toLowerCase()
  const listed = allTags.filter((tag) => tag.toLowerCase().includes(needle))

  return (
    <OverlayDialog
      id={id}
      title={t('Filters')}
      onClose={onClose}
      anchorRect={anchorRect}
      footer={
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onClear}
            disabled={!client && !year && !month && !tags.length}
            className="btn btn--plain"
          >
            {t('Clear filters')}
          </button>
          <button type="button" onClick={onClose} className="btn btn--primary">
            {count(shown, 'Show {n} project', 'Show {n} projects')}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label={t('Client')}>
          {(field) => (
            <select
              {...field}
              value={client}
              onChange={(event) => onChange({ client: event.target.value })}
            >
              <option value="">{t('All clients')}</option>
              {clients.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('Year')}>
            {(field) => (
              <select
                {...field}
                value={year}
                onChange={(event) => onChange({ year: event.target.value })}
              >
                <option value="">{t('All years')}</option>
                {years.map((number) => (
                  <option key={number} value={String(number)}>
                    {number}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('Month')}>
            {(field) => (
              <select
                {...field}
                value={month}
                onChange={(event) => onChange({ month: event.target.value })}
              >
                <option value="">{t('All months')}</option>
                {MONTHS.map((name, index) => (
                  <option key={name} value={String(index + 1)}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        {allTags.length ? (
          <div role="group" aria-label={t('Tags')} className="space-y-2">
            <p className="field-label" aria-hidden="true">
              {t('Tags')}
            </p>
            {allTags.length > MANY_TAGS ? (
              <input
                type="search"
                value={wanted}
                onChange={(event) => setWanted(event.target.value)}
                aria-label={t('Find tag…')}
                placeholder={t('Find tag…')}
                className="field field--search"
              />
            ) : null}
            <div className="flex flex-wrap gap-2">
              {listed.map((tag) => {
                const chosen = tags.includes(tag)
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() =>
                      onChange({
                        tags: chosen ? tags.filter((other) => other !== tag) : [...tags, tag],
                      })
                    }
                    className="chip"
                  >
                    {tag}
                  </button>
                )
              })}
            </div>
            {listed.length ? null : <p className="field-hint">{t('No tags found')}</p>}
          </div>
        ) : null}
      </div>
    </OverlayDialog>
  )
}
