import { t } from './i18n'
import { LOCALE } from './language'

/**
 * What the handle of a long list names: the next finer unit below what all photos of
 * the list share, so that it never repeats the title above them.
 */
export type DateScale = 'monthAndYear' | 'month' | 'day' | 'time'

/** What the handle shows, and the whole date for those who do not see the title. */
export type DateName = { label: string; full: string }

type DateText = string | null | undefined

/** No year has more days, so a longer time always spans two of them. */
const MORE_THAN_A_YEAR = 367 * 24 * 60 * 60 * 1000

/** A chosen year leaves its months to tell apart, a month its days, a day its times. */
export function scaleBelow(chosen: { year?: number; month?: number; day?: number }): DateScale {
  if (!chosen.year) return 'monthAndYear'
  if (!chosen.month) return 'month'
  return chosen.day ? 'time' : 'day'
}

/**
 * Read dates only until the scale is known. A photo without a capture date can
 * stand anywhere in the list, so the first and last photos alone cannot decide.
 */
export function scaleOf<T>(photos: Iterable<T>, dateOf: (photo: T) => DateText): DateScale {
  let first = Infinity
  let last = -Infinity
  for (const photo of photos) {
    const text = dateOf(photo)
    const time = text ? Date.parse(text) : NaN
    if (Number.isNaN(time)) continue
    if (time < first) first = time
    if (time > last) last = time
    // Nothing is coarser, so a large library is done after a few photos.
    if (last - first > MORE_THAN_A_YEAR) return 'monthAndYear'
  }
  if (first > last) return 'monthAndYear'
  const from = new Date(first)
  const to = new Date(last)
  if (from.getFullYear() !== to.getFullYear()) return 'monthAndYear'
  if (from.getMonth() !== to.getMonth()) return 'month'
  return from.getDate() === to.getDate() ? 'time' : 'day'
}

/** Names dates in one language. `nameDate` does it in that of the interface. */
export function dateNamer(locale: string = LOCALE) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, options)
  const month = format({ month: 'long', year: 'numeric' })
  const day = format({ day: 'numeric', month: 'long', year: 'numeric' })
  const time = format({ hour: '2-digit', minute: '2-digit' })
  const labels: Record<DateScale, Intl.DateTimeFormat> = {
    monthAndYear: month,
    month: format({ month: 'long' }),
    day: format({ weekday: 'short', day: 'numeric' }),
    time,
  }
  return (text: DateText, scale: DateScale): DateName => {
    const date = text ? new Date(text) : null
    if (!date || Number.isNaN(date.getTime())) {
      const unknown = t('Unknown date')
      return { label: unknown, full: unknown }
    }
    const full =
      scale === 'time'
        ? // Not one format: browsers join date and time with different words.
          `${day.format(date)}, ${time.format(date)}`
        : (scale === 'day' ? day : month).format(date)
    return { label: labels[scale].format(date), full }
  }
}

export const nameDate = dateNamer()
