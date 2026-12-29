import type { ImageHubAssetFilters } from '../api/hub'
import { kindIn, NO_PAPERS } from '../sourceFilter'
import { needsServerFor } from './abilities'
import { HERE, IN_OLD_PROJECT, IN_PROJECT, ONLY_HERE, TYPE } from './photos'
import { marks as places, type Value } from './rows'

/** The filters of the library for photos that only the phone has. */

/** What a list of the server can be asked for beside what the interface knows. */
type Filters = ImageHubAssetFilters & { only?: string; ratedBy?: string }

export type Choice = { where: string; values: Value[]; ids: string[] | null }

const isId = (text: string) => /^[0-9a-f-]{36}$/.test(text)

const startOf = (day: string, later = 0) => {
  const [year, month, date] = day.slice(0, 10).split('-').map(Number)
  return new Date(year, month - 1, date + later).getTime()
}

/** On the clock of the phone, as the timeline shows it. */
export const clock = (part: '%Y' | '%m' | '%d') =>
  `CAST(strftime('${part}', photos.taken / 1000, 'unixepoch', 'localtime') AS INTEGER)`

const ONLY: Record<string, string> = {
  picked: "EXISTS (SELECT 1 FROM inProjects i WHERE i.photo = photos.id AND i.flag = 'picked')",
  rejected: "EXISTS (SELECT 1 FROM inProjects i WHERE i.photo = photos.id AND i.flag = 'rejected')",
  unrated:
    '(NOT EXISTS (SELECT 1 FROM inProjects i WHERE i.photo = photos.id) OR ' +
    'EXISTS (SELECT 1 FROM inProjects i WHERE i.photo = photos.id AND coalesce(i.rating, 0) = 0))',
  without_project: 'NOT EXISTS (SELECT 1 FROM inProjects i WHERE i.photo = photos.id)',
}

/**
 * The photos of the phone in a list of the library. Null if only the server can say it. With
 * `sentToo`, those that the server has as well, for a list that it cannot answer now.
 */
export function choiceOf(scope: string, query: URLSearchParams, sentToo = false): Choice | null {
  let filters: Filters = {}
  try {
    filters = (JSON.parse(query.get('filters') || '{}') ?? {}) as Filters
  } catch {
    // The server says what is wrong with them.
    return null
  }
  if (needsServerFor(filters) || query.get('folder') || query.get('best_first') === 'true')
    return null
  const project = query.get('project_id')
  const conditions = [sentToo ? HERE : ONLY_HERE]
  const values: Value[] = [scope]
  if (project) {
    conditions[0] = `photos.id IN (SELECT link.photo FROM inProjects link
      JOIN photos ON photos.id = link.photo WHERE ${sentToo ? IN_OLD_PROJECT : IN_PROJECT})`
    values.push(project)
  }
  const add = (condition: string, ...more: Value[]) => {
    conditions.push(condition)
    values.push(...more)
  }

  const { types, ratings, labels, ids, only } = filters
  if (types?.length && types.length < 3) add(`${TYPE} IN (${places(types)})`, ...types)
  // All of them come from this phone, and none is a finished photo.
  if (filters.source === 'not-phone' || filters.origin === 'export') add('0')
  if (filters.source === NO_PAPERS)
    add(`coalesce(photos.kind, 'photo') NOT IN ('screenshot', 'document')`)
  const kind = kindIn(filters.source)
  if (kind) add(`coalesce(photos.kind, 'photo') = ?`, kind)
  const here = project ? ' AND i.project = ?' : ''
  const inProject = project ? [project] : []
  if (ratings?.length && Math.min(...ratings) > 0)
    add(
      `coalesce((SELECT max(i.rating) FROM inProjects i WHERE i.photo = photos.id${here}), 0) >= ?`,
      ...inProject,
      Math.min(...ratings)
    )
  if (labels?.length) {
    const has = `EXISTS (SELECT 1 FROM inProjects i WHERE i.photo = photos.id${here}
      AND coalesce(i.label, 'None') IN (${places(labels)}))`
    const none = labels.includes('None')
      ? ' OR NOT EXISTS (SELECT 1 FROM inProjects i WHERE i.photo = photos.id)'
      : ''
    add(`(${has}${none})`, ...inProject, ...labels)
  }
  if (only) add(ONLY[only] ?? '0')
  if (filters.dateFrom) add('photos.taken >= ?', startOf(filters.dateFrom))
  // The chosen day is included.
  if (filters.dateTo) add('photos.taken < ?', startOf(filters.dateTo, 1))
  // As text, because SQLite of old phones takes 999 values. An ID has nothing to escape.
  if (ids)
    add(
      `photos.id IN (${ids
        .filter(isId)
        .map((id) => `'${id}'`)
        .join(', ')})`
    )

  const [year, month, day] = ['year', 'month', 'day'].map((name) => Number(query.get(name)) || 0)
  if (year && (month || !day)) {
    const start = new Date(year, (month || 1) - 1, day || 1)
    // The 31st of June has no photos.
    if (day && start.getDate() !== day) add('0')
    const end = day ? new Date(year, month - 1, day + 1) : new Date(year, month || 12, 1)
    add('photos.taken >= ? AND photos.taken < ?', start.getTime(), end.getTime())
  } else {
    if (year) add(`${clock('%Y')} = ?`, year)
    if (month) add(`${clock('%m')} = ?`, month)
    if (day) add(`${clock('%d')} = ?`, day)
  }
  return { where: conditions.join(' AND '), values, ids: ids ?? null }
}
