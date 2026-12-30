// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'

/* In the settings, every section has the same structure and every action one
 * form. These are the findings D82 to D91 of docs/design-system/findings.md. */

const SOURCES = sourceFiles(import.meta.glob('/src/**/*.tsx', { query: '?raw' }))

/** Every section of the settings by its title, and the file that builds it. */
const SECTIONS: [string, string][] = [
  ['components/AppearanceSettings.tsx', 'Appearance'],
  ['components/LanguageSettings.tsx', 'Language'],
  ['components/AnalogSettings.tsx', 'Analog photography'],
  ['components/AppLockSettings.tsx', 'App lock'],
  ['components/InstallSettings.tsx', 'Install Arciva'],
  ['components/PairSettings.tsx', 'RAW and JPEG'],
  ['features/auth/AccountSettings.tsx', 'Account'],
  ['features/ai/AiSettings.tsx', 'AI'],
  ['features/ai/SearchSettings.tsx', 'Search by meaning'],
  ['features/things/RecognitionSettings.tsx', 'People and things'],
  ['components/BackupSettings.tsx', 'Backup of this phone'],
  ['components/StorageSettings.tsx', 'Storage'],
  ['components/OriginalsSettings.tsx', 'Storage of the originals'],
  ['components/modals/GeneralSettingsDialog.tsx', 'Switch from another app'],
  ['components/modals/GeneralSettingsDialog.tsx', 'Download all originals'],
  ['features/galleries/GalleryHostSettings.tsx', 'Galleries on the internet'],
  ['features/auth/ServerAccounts.tsx', 'Accounts of this server'],
  ['features/devices/DevicesSettings.tsx', 'Devices'],
  ['components/NetworkSettings.tsx', 'Phone and other devices'],
  ['components/DatabaseSettings.tsx', 'Place of the database'],
  ['components/UpdateSettings.tsx', 'Updates'],
]

/** What these sections are made of. */
const PARTS = [
  'features/auth/SecondFactor.tsx',
  'features/auth/Devices.tsx',
  'features/auth/SecurityEvents.tsx',
  'features/auth/AccountForm.tsx',
  'features/ai/SignIn.tsx',
  'features/galleries/GalleryHostSpace.tsx',
  'features/galleries/FlyToken.tsx',
]

const FILES = [...new Set([...SECTIONS.map(([path]) => path), ...PARTS])]
const source = (path: string) => {
  const text = SOURCES[`/src/${path}`]
  expect(text, path).toBeTruthy()
  return text
}
/** The files in which the pattern is found. */
const found = (pattern: RegExp, files = FILES) => files.filter((path) => pattern.test(source(path)))

describe('the settings', () => {
  it('has 21 sections', () => {
    expect(SECTIONS).toHaveLength(21)
  })

  it.each(SECTIONS)(
    '%s builds "%s" from Section, with one sentence below the title',
    (path, title) => {
      const text = source(path)
      const from = text.search(new RegExp(`<Section\\s+title=\\{t\\('${title}'\\)\\}\\s+hint=`))
      expect(from).toBeGreaterThan(-1)
    }
  )

  it.each([
    ['a section built by hand', /<section\b/],
    ['a title built by hand', /<h[34]\b/],
    ['a font size of its own', /text-\[\d+px\]/],
    ['a colour as a raw variable', /var\(--/],
    ['a switch built by hand', /role="switch"/],
    ['a checkbox that works at once', /type="checkbox"(?![^>]*name=)/],
    ['a row that is narrower than its section', /max-w-sm/],
    ['bare details', /<(details|summary)\b/],
    ['a list built by hand', /divide-y/],
    ['bare radio buttons', /type="radio"/],
    ['a filled red button outside of a dialog', /btn--danger(?!-plain)/],
    ['an explanation that is only in a title', /<button\b[^>]*?\stitle=/s],
    ['an error or warning as colored text', /text-(danger|warning-text)\b/],
  ])('has no %s', (_, pattern) => {
    expect(found(pattern)).toEqual([])
  })

  it('has no filled button in a section', () => {
    // Where the server demands a second factor, the form is a page of its own.
    const forPages = ['features/auth/AccountForm.tsx', 'features/auth/SecondFactor.tsx']
    expect(
      found(
        /btn--primary/,
        FILES.filter((path) => !forPages.includes(path))
      )
    ).toEqual([])
    for (const path of forPages) expect(source(path)).toMatch(/main \? 'btn--primary'/)
  })

  it.each(['features/auth/AccountForm.tsx', 'features/ai/SearchSettings.tsx'])(
    '%s has "Cancel" on the left of the action of its form',
    (path) => {
      const text = source(path)
      const form = text.slice(text.lastIndexOf('<form'))
      expect(form.indexOf("t('Cancel')")).toBeGreaterThan(-1)
      expect(form.indexOf("t('Cancel')")).toBeLessThan(form.indexOf('type="submit"'))
    }
  )

  it('ends with "Done", because every setting saves itself', () => {
    const dialog = source('components/modals/GeneralSettingsDialog.tsx')
    expect(dialog).toMatch(/footerRight=\{\s*<button[^>]*btn--secondary[^>]*>\s*\{t\('Done'\)\}/)
  })

  it('shows a state as StateSign, and news as a badge for news', () => {
    for (const path of [
      'features/auth/SecondFactor.tsx',
      'features/ai/AiSettings.tsx',
      'features/things/RecognitionSettings.tsx',
      'components/OriginalsSettings.tsx',
    ])
      expect(source(path), path).toContain('<StateSign')
    expect(source('features/auth/Devices.tsx')).toContain('badge badge--news')
    expect(source('components/UpdateSettings.tsx')).not.toContain('message--warning')
  })

  it('names two different sections differently', () => {
    // In one file, the same title twice is one section in two states.
    const titles = FILES.flatMap((path) => [
      ...new Set(
        [...source(path).matchAll(/<Section\s+title=\{t\('([^']+)'/g)].map((match) => match[1])
      ),
    ])
    expect(titles.filter((title, index) => titles.indexOf(title) !== index)).toEqual([])
  })

  it('marks the part that is read as a jump mark, not as a page', () => {
    const marks = source('components/SectionNav.tsx')
    expect(marks).toContain("aria-current={current === id ? 'true' : undefined}")
    expect(marks).not.toContain('aria-current="page"')
  })
})
