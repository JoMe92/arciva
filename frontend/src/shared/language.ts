/** Of all texts of the interface. */
const LANGUAGE = 'en'

/** For those whose browser speaks another language: day before month, and 24 hours. */
const USUAL = 'en-GB'

/**
 * How dates and numbers are written. Always in the language of the interface, as "Januar 2024"
 * above "3 photos" is neither. The habits of a country only count if they belong to it.
 */
export const LOCALE =
  (typeof navigator === 'undefined' ? [] : (navigator.languages ?? [navigator.language])).find(
    (tag) => tag?.split('-')[0] === LANGUAGE
  ) ?? USUAL
