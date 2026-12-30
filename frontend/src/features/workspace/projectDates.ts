import type { DateScale } from '../../shared/dateScale'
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
  months: Map<number, MonthBuilder>
}

type MonthBuilder = {
  id: string
  year: string
  month: string
  label: string
  sortValue: number
  parentYearId: string
  days: Map<number, DayBuilder>
}

type DayBuilder = {
  canReuseLocalDay?: boolean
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

// Camera timestamps are local wall times. Keep offsets, Z, 24:00 and
// malformed times on the normal Date path, since they can change the day.
const localTime = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?$/

// Check the boundaries only when a second time might reuse the day. On days
// with a clock change, let Date handle any skipped local times individually.
function hasStableLocalTime(prefix: string) {
  const start = new Date(prefix + '00:00')
  const end = new Date(prefix + '23:59:59.999')
  return (
    start.getDate() === Number(prefix.slice(8, 10)) &&
    end.getDate() === start.getDate() &&
    start.getTimezoneOffset() === end.getTimezoneOffset()
  )
}

export function buildDateTree(items: Photo[]): DateTreeBuildResult {
  const yearMap = new Map<number, YearBuilder>()
  const photoKeyMap = new Map<string, string>()

  // Remember repeated timestamps within this build only. A long shoot may have
  // thousands of distinct times but only a handful of local calendar days.
  const recent = new Map<string, DayBuilder>()
  items.forEach((photo) => {
    const candidate = photo.capturedAt ?? photo.uploadedAt ?? photo.date ?? ''
    const counted = isNotUploaded(photo) ? 0 : 1
    let cached = recent.get(candidate)
    if (!cached && !candidate.endsWith('Z') && localTime.test(candidate)) {
      const year = yearMap.get(Number(candidate.slice(0, 4)))
      const month = year?.months.get(Number(candidate.slice(5, 7)))
      const day = month?.days.get(Number(candidate.slice(8, 10)))
      if (day) {
        day.canReuseLocalDay ??= hasStableLocalTime(candidate.slice(0, 11))
        if (day.canReuseLocalDay) cached = day
      }
    }
    if (cached) {
      photoKeyMap.set(photo.id, cached.id)
      cached.count += counted
      return
    }
    const parsed = new Date(candidate)
    // Group by local calendar parts. Map also groups the NaN values of invalid
    // dates together. Only create URL keys and labels when a node is new.
    const yearNumber = parsed.getFullYear()
    const monthNumber = parsed.getMonth() + 1
    const dayNumber = parsed.getDate()
    const valid = !Number.isNaN(yearNumber)

    let yearBuilder = yearMap.get(yearNumber)
    if (!yearBuilder) {
      const year = valid ? String(yearNumber) : UNKNOWN_VALUE
      yearBuilder = {
        id: year,
        year,
        label: valid ? year : t('Unknown date'),
        sortValue: valid ? yearNumber : Number.NEGATIVE_INFINITY,
        months: new Map(),
      }
      yearMap.set(yearNumber, yearBuilder)
    }

    let monthBuilder = yearBuilder.months.get(monthNumber)
    if (!monthBuilder) {
      const month = valid ? String(monthNumber).padStart(2, '0') : UNKNOWN_VALUE
      monthBuilder = {
        id: makeMonthKey(yearBuilder.year, month),
        year: yearBuilder.year,
        month,
        label: localizedMonthLabel(month),
        sortValue: valid ? monthNumber : Number.NEGATIVE_INFINITY,
        parentYearId: yearBuilder.id,
        days: new Map(),
      }
      yearBuilder.months.set(monthNumber, monthBuilder)
    }

    let dayBuilder = monthBuilder.days.get(dayNumber)
    if (!dayBuilder) {
      const day = valid ? String(dayNumber).padStart(2, '0') : UNKNOWN_VALUE
      dayBuilder = {
        id: makeDayKey(yearBuilder.year, monthBuilder.month, day),
        year: yearBuilder.year,
        month: monthBuilder.month,
        day,
        label: valid ? formatDate(parsed) : t('Unknown day'),
        sortValue: valid ? parsed.getTime() : Number.NEGATIVE_INFINITY,
        count: 0,
        parentYearId: yearBuilder.id,
        parentMonthId: monthBuilder.id,
      }
      monthBuilder.days.set(dayNumber, dayBuilder)
    }
    dayBuilder.count += counted
    photoKeyMap.set(photo.id, dayBuilder.id)
    if (recent.size === 256) recent.clear()
    recent.set(candidate, dayBuilder)
  })

  const dateLabels = new Map<string, string>()

  // Roll up counts once per day and month instead of updating three counters per photo.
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
            count: days.reduce((total, day) => total + day.count, 0),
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
        count: months.reduce((total, month) => total + month.count, 0),
        year: yearBuilder.year,
        months,
      }
      dateLabels.set(yearNode.id, yearNode.label)

      return yearNode
    })

  return { years, dateLabels, photoKeyMap }
}

/** The handle names the first unit that differs. Unknown dates sort last and
 * do not affect the scale, just as when reading the individual timestamps. */
export function calendarScale(years: DateTreeYearNode[]): DateScale {
  const [first, second] = years
  if (!first || first.year === UNKNOWN_VALUE || (second && second.year !== UNKNOWN_VALUE))
    return 'monthAndYear'
  if (first.months.length > 1) return 'month'
  return first.months[0].days.length > 1 ? 'day' : 'time'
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
