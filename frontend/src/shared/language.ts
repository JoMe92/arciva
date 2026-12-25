/** Of all texts of the interface. */
const LANGUAGE = 'en'

/** For those whose browser speaks another language: day before month, and 24 hours. */
const USUAL = 'en-GB'

/**
 * Only the first language of the browser says where somebody lives. German browsers also
 * name `en-US` further down, but nobody there writes the month before the day.
 */
export const localeFor = (first: string | undefined) =>
  first?.split('-')[0] === LANGUAGE ? first : USUAL

/**
 * How dates and numbers are written. Always in the language of the interface, as "Januar 2024"
 * above "3 photos" is neither. The habits of a country only count if they belong to it.
 */
export const LOCALE = localeFor(
  typeof navigator === 'undefined' ? undefined : (navigator.languages?.[0] ?? navigator.language)
)
