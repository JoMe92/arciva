export type Language = 'en' | 'de'

/** Each one in its own words, so that it is found by those who speak it. */
export const LANGUAGES: Record<Language, string> = { en: 'English', de: 'Deutsch' }

const STORAGE_KEY = 'arciva-language'
/** For those whose browser speaks another language: day before month, and 24 hours. */
const USUAL: Record<Language, string> = { en: 'en-GB', de: 'de-DE' }

const isLanguage = (value: string | null | undefined): value is Language =>
  value != null && Object.hasOwn(LANGUAGES, value)

/** What somebody chose on this device, or null. */
export function chosenLanguage(): Language | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    return isLanguage(stored) ? stored : null
  } catch {
    return null
  }
}

/** Counts from the next start of the page, see `LANGUAGE`. */
export function chooseLanguage(language: Language | null) {
  if (language) localStorage.setItem(STORAGE_KEY, language)
  else localStorage.removeItem(STORAGE_KEY)
}

const tags =
  typeof navigator === 'undefined'
    ? []
    : (navigator.languages ?? [navigator.language]).filter(Boolean)

/** The first one of the device that Arciva has, otherwise English. */
export const languageOfDevice = (wanted: readonly string[] = tags): Language =>
  wanted.map((tag) => tag.split('-')[0].toLowerCase()).find(isLanguage) ?? 'en'

/**
 * Of all texts of the interface. It stays the same until the page is loaded again, so texts
 * in constants have the right language as well.
 */
export const LANGUAGE: Language = chosenLanguage() ?? languageOfDevice()

/**
 * Only the first language of the browser says where somebody lives. German browsers also
 * name `en-US` further down, but nobody there writes the month before the day.
 */
export const localeFor = (first: string | undefined) =>
  first?.split('-')[0] === LANGUAGE ? first : USUAL[LANGUAGE]

/**
 * How dates and numbers are written. Always in the language of the interface, as "Januar 2024"
 * above "3 photos" is neither. The habits of a country only count if they belong to it.
 */
export const LOCALE = localeFor(tags[0])

const numbers = new Map<string, Intl.NumberFormat>()

/**
 * `value.toLocaleString(LOCALE, options)`, which would make a new formatter for each number. That
 * takes most of the time, and a slider that moves writes many of them.
 */
export function localNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
  const key = JSON.stringify(options)
  const format = numbers.get(key) ?? new Intl.NumberFormat(LOCALE, options)
  numbers.set(key, format)
  return format.format(value)
}

/** `value.toFixed(digits)` as the language writes it: "1.5" or "1,5". `numberIn` reads both. */
export const fixed = (value: number, digits: number) =>
  localNumber(value, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
    useGrouping: false,
  })
