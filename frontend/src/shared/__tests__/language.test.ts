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
