import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it.each([
  [['de-AT', 'de', 'en-US', 'en'], 'de-AT'],
  [['fr-FR', 'en-US'], 'en-GB'],
  [['fr-FR', 'de-AT'], 'de-DE'],
  [['en-US', 'de'], 'en-US'],
  [['en'], 'en'],
  [[], 'en-GB'],
])('writes dates for a browser with %j like %s', async (languages, locale) => {
  vi.stubGlobal('navigator', { languages, language: languages[0] })
  vi.resetModules()
  expect((await import('../language')).LOCALE).toBe(locale)
})

it.each([
  ['de-DE', '1234,50', '0,0'],
  ['en-US', '1234.50', '0.0'],
])('writes decimals for %s without groups, as they can be typed again', async (tag, some, none) => {
  vi.stubGlobal('navigator', { languages: [tag], language: tag })
  vi.resetModules()
  const { fixed } = await import('../language')
  expect([fixed(1234.5, 2), fixed(0, 1)]).toEqual([some, none])
})
