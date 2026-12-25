import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

it.each([
  [['de-DE', 'de', 'en-US', 'en'], 'en-GB'],
  [['en-US', 'de'], 'en-US'],
  [['en'], 'en'],
  [[], 'en-GB'],
])('writes dates for a browser with %j like %s', async (languages, locale) => {
  vi.stubGlobal('navigator', { languages, language: languages[0] })
  vi.resetModules()
  expect((await import('../language')).LOCALE).toBe(locale)
})
