import { count, t } from './i18n'
import { LOCALE, fixed, localNumber } from './language'

/**
 * How a date, a number, a size, a share and a duration are written. Every one has one form,
 * see "Dates and numbers" in docs/design-system/patterns.md. Nothing else calls `Intl` or
 * `toLocale…`, so the same file is never "5.25 MB" here and "5.3 MB" there.
 */

/** What stands where a value is not known. */
export const EMPTY = '—'

type Moment = Date | string | number

const DAY = { year: 'numeric', month: 'short', day: 'numeric' } as const
const CLOCK = { hour: '2-digit', minute: '2-digit' } as const

const dates = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(LOCALE, options)
// A device can change zones while a project stays open. Cached formatters keep the old zone.
export const localTimeZone = () => dates({}).resolvedOptions().timeZone

const DATE = dates(DAY)
const DATE_TIME = dates({ ...DAY, ...CLOCK })
/** For times that mean the same clock everywhere, such as those of a GPS track. */
const DATE_TIME_UTC = dates({ ...DAY, ...CLOCK, timeZone: 'UTC' })
const TIME = dates(CLOCK)
const WEEKDAY = dates({ weekday: 'long', month: 'long', day: 'numeric' })
const MONTH = dates({ month: 'long' })
const MONTH_YEAR = dates({ year: 'numeric', month: 'long' })

/** `Intl` throws for a date that is none. */
const written = (format: Intl.DateTimeFormat, moment: Moment | null | undefined) => {
  if (moment == null || moment === '') return EMPTY
  const date = new Date(moment)
  return Number.isNaN(date.getTime()) ? EMPTY : format.format(date)
}

/** "26 Dec 2026" */
export const formatDate = (moment: Moment | null | undefined) => written(DATE, moment)

/** "26 Dec 2026, 11:33". With `zone`, on the clock of UTC and not of this device. */
export const formatDateTime = (moment: Moment | null | undefined, zone?: 'UTC') =>
  written(zone ? DATE_TIME_UTC : DATE_TIME, moment)

/** "11:33", where the day is said in words or is today. */
export const formatClock = (moment: Moment | null | undefined) => written(TIME, moment)

/** "Saturday, 26 December", for a day of the next weeks. */
export const formatWeekday = (moment: Moment | null | undefined) => written(WEEKDAY, moment)

/** "December", below a year. */
export const formatMonth = (moment: Moment | null | undefined) => written(MONTH, moment)

/** "December 2026" */
export const formatMonthYear = (moment: Moment | null | undefined) => written(MONTH_YEAR, moment)

/** "1,234" */
export const formatNumber = (value: number) => localNumber(value)

/** "2.5": always `digits` places and no groups, so that it can be typed again. */
export const formatDecimal = fixed

/** "2.8" and "35": at most `digits` places, for what a camera measured. */
export const formatRounded = (value: number, digits: number) =>
  localNumber(value, { maximumFractionDigits: digits, useGrouping: false })

/**
 * "1.2k", only where a whole number has no room: in trees and on the map. Below a
 * thousand it is exact.
 */
export function formatCount(value: number): string {
  if (value < 1000) return formatNumber(value)
  // 999,950 would be "1000.0k".
  return value < 999_950
    ? t('{value}k', { value: formatDecimal(value / 1000, 1) })
    : t('{value}M', { value: formatDecimal(value / 1_000_000, 1) })
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB']
/** Three digits say enough: "5.25 MB", "12.3 MB", "271 GB". */
const places = (value: number) => (value >= 100 ? 0 : value >= 10 ? 1 : 2)

/** "5.25 MB", "271 GB", "1.5 TB". 1 KB is 1024 B, as the server counts. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return EMPTY
  let unit = 0
  let value = bytes
  const last = UNITS.length - 1
  // "1010 GB" has four digits, and reads as more exact than "0.99 TB".
  while (unit < last && Number(value.toFixed(places(value))) >= 1000) {
    value /= 1024
    unit += 1
  }
  const digits = unit ? places(value) : 0
  return `${localNumber(value, { maximumFractionDigits: digits })} ${UNITS[unit]}`
}

/**
 * "42%" of a share from 0 to 1, as the language writes it ("42 %" in German). Rounded
 * down: 100 % means that it is done. Always with `digits` places, so a value that moves
 * keeps its width.
 */
export function formatPercent(share: number, digits = 0): string {
  const steps = 100 * 10 ** digits
  // 0.29 × 100 is 28.999999999999996.
  const whole = Math.floor(share * steps + 1e-6) / steps
  return localNumber(whole, {
    style: 'percent',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

/** "$1.50", what a provider charges. */
export const formatDollars = (value: number) =>
  value.toLocaleString(LOCALE, {
    style: 'currency',
    currency: 'USD',
    // British English would write "US$1.50".
    currencyDisplay: 'narrowSymbol',
  })

/** "6000 × 4000", or "21 × 29.7 cm" with a unit. No groups: these are not amounts. */
export function formatSize(width: number, height: number, unit?: 'px' | 'cm'): string {
  return `${formatRounded(width, 1)} × ${formatRounded(height, 1)}${unit ? ` ${unit}` : ''}`
}

/** "1:05", the length of a film or a piece of music. */
export function formatDuration(seconds: number): string {
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** "about 5 minutes left". Starts in lower case, as it often follows a comma. */
export function timeLeft(seconds: number): string {
  if (seconds < 60) return t('less than a minute left')
  const minutes = Math.ceil(seconds / 60)
  if (minutes < 90) {
    // More exact numbers would only pretend to know.
    const rounded = minutes > 20 ? 5 * Math.round(minutes / 5) : minutes
    return count(rounded, 'about {n} minute left', 'about {n} minutes left')
  }
  return t('about {value} hours left', { value: formatNumber(Math.round(minutes / 60)) })
}
