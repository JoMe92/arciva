import { formatDate, formatMonth, formatMonthYear } from '../../shared/format'
import { t } from '../../shared/i18n'
import { isNotUploaded } from './photoFacts'
import type { DateTreeDayNode, DateTreeMonthNode, DateTreeYearNode, Photo } from './types'

const DATE_KEY_DELIM = '__'
const UNKNOWN_VALUE = 'unknown'

function localizedMonthLabel(monthValue: string) {
  if (monthValue === UNKNOWN_VALUE) return t('Unknown month')
  const monthNumber = Number(monthValue)
  if (!Number.isFinite(monthNumber) || monthNumber < 1 || monthNumber > 12)
    return t('Unknown month')
  return formatMonth(new Date(2000, monthNumber - 1, 1))
}

type YearBuilder = {
  id: string
  year: string
  label: string
  sortValue: number
  count: number
  months: Map<string, MonthBuilder>
}

type MonthBuilder = {
  id: string
  year: string
  month: string
  label: string
  sortValue: number
  count: number
  parentYearId: string
  days: Map<string, DayBuilder>
}

type DayBuilder = {
  id: string
  year: string
  month: string
  day: string
  label: string
  sortValue: number
  count: number
  parentYearId: string
  parentMonthId: string
}

type DateTreeBuildResult = {
  years: DateTreeYearNode[]
  /** What a filter by a year, a month or a day is called, by the key of the date. */
  dateLabels: Map<string, string>
  /** The key of the day of each photo. */
  photoKeyMap: Map<string, string>
}

/** "August 2026", because the month alone does not say which year is shown. */
function monthOfYearLabel(year: string, month: string) {
  const known = year !== UNKNOWN_VALUE && month !== UNKNOWN_VALUE
  return known
    ? formatMonthYear(new Date(Number(year), Number(month) - 1, 1))
    : localizedMonthLabel(month)
}

/** The key of a year or a month is the start of the keys of its days. */
export const inDate = (dayKey: string | undefined, dateKey: string) =>
  dayKey === dateKey || Boolean(dayKey?.startsWith(dateKey + DATE_KEY_DELIM))

export function makeMonthKey(year: string, month: string) {
  return `${year}${DATE_KEY_DELIM}${month}`
}

export function makeDayKey(year: string, month: string, day: string) {
  return `${year}${DATE_KEY_DELIM}${month}${DATE_KEY_DELIM}${day}`
}

export function buildDateTree(items: Photo[]): DateTreeBuildResult {
  const yearMap = new Map<string, YearBuilder>()
  const photoKeyMap = new Map<string, string>()

  // Remember repeated timestamps within this build only. A long shoot may have
  // thousands of distinct times but only a handful of local calendar days.
  const recent = new Map<string, [YearBuilder, MonthBuilder, DayBuilder]>()
  items.forEach((photo) => {
    const candidate = photo.capturedAt ?? photo.uploadedAt ?? photo.date ?? ''
    const counted = isNotUploaded(photo) ? 0 : 1
    const cached = recent.get(candidate)
    if (cached) {
      const [year, month, day] = cached
      photoKeyMap.set(photo.id, day.id)
      year.count += counted
      month.count += counted
      day.count += counted
      return
    }
    const parsed = new Date(candidate)
    const valid = !Number.isNaN(parsed.getTime())
    const yearId = valid ? String(parsed.getFullYear()) : UNKNOWN_VALUE
    const month = valid ? String(parsed.getMonth() + 1).padStart(2, '0') : UNKNOWN_VALUE
    const day = valid ? String(parsed.getDate()).padStart(2, '0') : UNKNOWN_VALUE
    const monthId = makeMonthKey(yearId, month)
    const dayId = makeDayKey(yearId, month, day)

    let yearBuilder = yearMap.get(yearId)
    if (!yearBuilder) {
      yearBuilder = {
        id: yearId,
        year: yearId,
        label: valid ? yearId : t('Unknown date'),
        sortValue: valid ? Number(yearId) : Number.NEGATIVE_INFINITY,
        count: 0,
        months: new Map(),
      }
      yearMap.set(yearId, yearBuilder)
    }
    yearBuilder.count += counted

    let monthBuilder = yearBuilder.months.get(monthId)
    if (!monthBuilder) {
      monthBuilder = {
        id: monthId,
        year: yearId,
        month,
        label: localizedMonthLabel(month),
        sortValue: valid ? Number(month) : Number.NEGATIVE_INFINITY,
        count: 0,
        parentYearId: yearBuilder.id,
        days: new Map(),
      }
      yearBuilder.months.set(monthId, monthBuilder)
    }
    monthBuilder.count += counted

    let dayBuilder = monthBuilder.days.get(dayId)
    if (!dayBuilder) {
      dayBuilder = {
        id: dayId,
        year: yearId,
        month,
        day,
        label: valid ? formatDate(parsed) : t('Unknown day'),
        sortValue: valid ? parsed.getTime() : Number.NEGATIVE_INFINITY,
        count: 0,
        parentYearId: yearBuilder.id,
        parentMonthId: monthBuilder.id,
      }
      monthBuilder.days.set(dayId, dayBuilder)
    }
    dayBuilder.count += counted
    photoKeyMap.set(photo.id, dayBuilder.id)
    if (recent.size === 256) recent.clear()
    recent.set(candidate, [yearBuilder, monthBuilder, dayBuilder])
  })

  const dateLabels = new Map<string, string>()

  const years: DateTreeYearNode[] = Array.from(yearMap.values())
    .sort((a, b) => b.sortValue - a.sortValue || a.label.localeCompare(b.label))
    .map((yearBuilder) => {
      const months: DateTreeMonthNode[] = Array.from(yearBuilder.months.values())
        .sort((a, b) => b.sortValue - a.sortValue || a.label.localeCompare(b.label))
        .map((monthBuilder) => {
          const days: DateTreeDayNode[] = Array.from(monthBuilder.days.values())
            .sort((a, b) => b.sortValue - a.sortValue || a.label.localeCompare(b.label))
            .map((dayBuilder) => {
              const node: DateTreeDayNode = {
                id: dayBuilder.id,
                label: dayBuilder.label,
                count: dayBuilder.count,
                year: dayBuilder.year,
                month: dayBuilder.month,
                day: dayBuilder.day,
                parentYearId: dayBuilder.parentYearId,
                parentMonthId: dayBuilder.parentMonthId,
              }
              dateLabels.set(node.id, node.label)
              return node
            })

          const monthNode: DateTreeMonthNode = {
            id: monthBuilder.id,
            label: monthBuilder.label,
            count: monthBuilder.count,
            year: monthBuilder.year,
            month: monthBuilder.month,
            parentYearId: monthBuilder.parentYearId,
            days,
          }
          dateLabels.set(monthNode.id, monthOfYearLabel(monthNode.year, monthNode.month))

          return monthNode
        })

      const yearNode: DateTreeYearNode = {
        id: yearBuilder.id,
        label: yearBuilder.label,
        count: yearBuilder.count,
        year: yearBuilder.year,
        months,
      }
      dateLabels.set(yearNode.id, yearNode.label)

      return yearNode
    })

  return { years, dateLabels, photoKeyMap }
}

export function normalizeYearParam(value: string | null): string | null {
  if (!value) return null
  if (value.toLowerCase() === UNKNOWN_VALUE) return UNKNOWN_VALUE
  const year = Number(value)
  return Number.isFinite(year) ? String(Math.trunc(year)) : null
}

export function normalizeMonthParam(value: string | null): string | null {
  if (!value) return null
  if (value.toLowerCase() === UNKNOWN_VALUE) return UNKNOWN_VALUE
  const month = Number(value)
  if (!Number.isFinite(month)) return null
  if (month < 1 || month > 12) return null
  return String(Math.trunc(month)).padStart(2, '0')
}

export function normalizeDayParam(value: string | null): string | null {
  if (!value) return null
  if (value.toLowerCase() === UNKNOWN_VALUE) return UNKNOWN_VALUE
  const day = Number(value)
  if (!Number.isFinite(day)) return null
  if (day < 1 || day > 31) return null
  return String(Math.trunc(day)).padStart(2, '0')
}
