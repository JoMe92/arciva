import type { Project } from './types'
import { t } from '../../shared/i18n'

export const MONTHS = [
  t('January'),
  t('February'),
  t('March'),
  t('April'),
  t('May'),
  t('June'),
  t('July'),
  t('August'),
  t('September'),
  t('October'),
  t('November'),
  t('December'),
]

/** Empty texts let every project through. The month is a number from 1. */
export type ProjectFilterValues = { client: string; year: string; month: string; tags: string[] }

export const NO_PROJECT_FILTERS: ProjectFilterValues = { client: '', year: '', month: '', tags: [] }

export function fitsFilters(
  project: Project,
  search: string,
  { client, year, month, tags }: ProjectFilterValues
) {
  if (search && !project.title.toLowerCase().includes(search.toLowerCase())) return false
  if (client && project.client !== client) return false
  if (tags.length && !project.tags?.some((tag) => tags.includes(tag))) return false
  if (!year && !month) return true
  const created = new Date(project.createdAt ?? Number.NaN)
  return (
    (!year || String(created.getFullYear()) === year) &&
    (!month || String(created.getMonth() + 1) === month)
  )
}
