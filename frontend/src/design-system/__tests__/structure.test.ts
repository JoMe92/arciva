// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'

/* Keeps D40 and D114 to D120 of docs/design-system/findings.md from coming back: sections,
   lists, fields, what opens and closes, links to the guide, and one name for a radius. */

const SOURCES = sourceFiles(
  import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], { query: '?raw' })
)
const source = (path: string) => {
  const text = SOURCES[`/src/${path}`]
  if (text === undefined) throw new Error(`${path} is gone: take it out of this test`)
  return text
}

/** How often something is in each file, only where it is there at all. */
const counted = (count: (text: string) => number) =>
  Object.fromEntries(
    Object.entries(SOURCES)
      .map(([path, text]) => [path.replace('/src/', ''), count(text)] as const)
      .filter(([, number]) => number)
  )
const found = (pattern: RegExp) => counted((text) => [...text.matchAll(pattern)].length)

/** Nothing new, and no more than before. A file that has less may stay in the list. */
const expectNoMoreThan = (now: Record<string, number>, before: Record<string, number>) =>
  expect(Object.entries(now).filter(([path, count]) => count > (before[path] ?? 0))).toEqual([])

/** Every matching tag, also when an arrow function in it has a ">". */
function tags(text: string, name: RegExp): string[] {
  return [...text.matchAll(name)].map(({ index }) => {
    let depth = 0
    let end = index
    for (; end < text.length; end++) {
      if (text[end] === '{') depth++
      else if (text[end] === '}') depth--
      else if (text[end] === '>' && depth === 0) break
    }
    return text.slice(index, end)
  })
}

/** Where nothing is written: these have forms of their own. */
const NO_TEXT = /type="(checkbox|radio|range|file|color|hidden)"/
const FIELD = /\{\.\.\.field\}|className=(\{`|\{?")[^`"]*\bfield\b/
const ownFields = (text: string) =>
  tags(text, /<(input|textarea)\b/g).filter((tag) => !NO_TEXT.test(tag) && !FIELD.test(tag)).length

describe('fields (FORM-15)', () => {
  it('uses Field for values entered or selected in a dialog (D40)', () => {
    const wrong = counted(
      (text) =>
        [...text.matchAll(/<(ModalShell|OverlayDialog)\b[\s\S]*?<\/\1>/g)]
          .flatMap(([dialog]) => tags(dialog, /<(input|textarea|select|SourceSelect)\b/g))
          .filter((tag) => !NO_TEXT.test(tag) && !tag.includes('field--search'))
          .filter((tag) => !tag.includes('{...field}')).length
    )
    expect(wrong).toEqual({})
  })

  it('have the look of `.field` everywhere but where others change the file', () => {
    expectNoMoreThan(counted(ownFields), {
      // The title in the header is edited in place.
      'features/hub/ImageHubBrowser.tsx': 2,
      'features/workspace/components/PhotoFinderFields.tsx': 1,
      'features/workspace/components/Sidebar.tsx': 4,
      'features/workspace/components/TopBar.tsx': 1,
    })
  })

  it.each([
    'components/DatabaseSettings.tsx',
    'components/modals/DeleteModal.tsx',
    'components/modals/FilmDataDialog.tsx',
    'components/modals/ProjectFields.tsx',
    'features/ai/SearchSettings.tsx',
    'features/auth/AccountForm.tsx',
    'features/auth/AuthGate.tsx',
    'features/galleries/GalleryLink.tsx',
    'features/hub/components/ProjectPicker.tsx',
    'features/things/NameForm.tsx',
    'features/workspace/components/PhotoFinderFields.tsx',
    'pages/ColorProfiles.tsx',
    'features/auth/ConnectForm.tsx',
    'visitor/Dialogs.tsx',
    'visitor/VisitorPage.tsx',
  ])('are built with Field in %s', (path) => {
    expect(source(path)).toContain('<Field')
    // The label is part of the element, so nobody forgets to connect it.
    expect(source(path)).not.toMatch(/<label className="field-label/)
  })

  it('and forms say what is wrong without a colour or box of their own (FB-8)', () => {
    const FORMS = [
      'components/modals/DeleteModal.tsx',
      'components/modals/FilmDataDialog.tsx',
      'components/modals/ProjectFields.tsx',
      'components/modals/ProjectSettingsDialog.tsx',
      'features/ai/RatingReasons.tsx',
      'features/auth/AuthGate.tsx',
      'features/hub/components/AddToProjectDialog.tsx',
      'features/hub/components/ImportQueueDialog.tsx',
      'features/hub/components/ProjectPicker.tsx',
      'features/moving/CatalogCard.tsx',
      'features/workspace/components/ImportFromLibrary.tsx',
      'features/workspace/components/InspectorPanel.tsx',
      'features/workspace/components/LooksTool.tsx',
      'features/workspace/components/RetouchTool.tsx',
      'features/workspace/components/SortSelect.tsx',
      'features/auth/ConnectForm.tsx',
      'pages/Share.tsx',
      'pages/Switch.tsx',
    ]
    const own = /text-danger\b|text-\[var\(--danger\b|bg-\[var\(--danger-surface/
    // The second choice of the dialog that deletes a project is an option, not an error.
    const text = (path: string) => source(path).replace(/<fieldset[\s\S]*?<\/fieldset>/g, '')
    expect(FORMS.filter((path) => own.test(text(path)))).toEqual([])
  })
})

describe('what opens and closes (LAY-16)', () => {
  it('is Disclosure', () => {
    expectNoMoreThan(found(/<details\b/g), {
      'components/Disclosure.tsx': 1,
      // Others change these files.
    })
  })
})

describe('one frame per group (LIST-3)', () => {
  it('uses bare lists and disclosures inside a card, list or disclosure', () => {
    const doubled = counted((text) => {
      if (!/<(List|Disclosure)\b/.test(text)) return 0
      const parents: boolean[] = []
      let violations = 0
      for (const tag of tags(text, /<\/?(List|Disclosure|Card|div|section|form|li)\b/g)) {
        if (tag.startsWith('</')) {
          parents.pop()
          continue
        }
        const group = /^<(List|Disclosure)\b/.test(tag)
        const bare = /\sbare(?:=\{true\})?(?=\s|\/|$)/.test(tag)
        if (group && parents.includes(true) && !bare) violations++
        // The login form still uses the larger radius.
        const card =
          /^<Card\b/.test(tag) ||
          (/\brounded-(card|3xl)\b/.test(tag) && /["'`\s]border["'`\s]/.test(tag))
        if (!tag.endsWith('/')) parents.push(group || card)
      }
      return violations
    })
    expect(doubled).toEqual({})
  })
})

describe('lists (LIST-6)', () => {
  it.each([
    'features/creations/MusicDialog.tsx',
    'features/devices/HelpAnother.tsx',
    'features/devices/WorkList.tsx',
    'features/hub/components/DamagedPhotosNotice.tsx',
    'features/hub/components/ImportQueueDialog.tsx',
    'features/hub/components/ProjectPicker.tsx',
    'pages/ColorProfiles.tsx',
  ])('are built with List in %s', (path) => {
    expect(source(path)).toContain('<List')
    expect(source(path)).not.toMatch(/\bdivide-y\b|<li className="[^"]*\bborder-b\b/)
  })
})

describe('sections (LAY-15)', () => {
  it.each([
    ['components/modals/FilmDataDialog.tsx', false],
    ['components/modals/ProjectSettingsDialog.tsx', false],
    ['features/creations/Panel.tsx', false],
    ['features/hub/components/ImportQueueDialog.tsx', false],
    ['features/devices/BackupCard.tsx', true],
    ['features/devices/HelpAnother.tsx', true],
    ['features/devices/HomeStorage.tsx', true],
    ['features/devices/WorkList.tsx', true],
    ['features/moving/CatalogCard.tsx', true],
    ['pages/ColorProfiles.tsx', true],
    ['pages/Devices.tsx', true],
    ['pages/People.tsx', true],
    ['pages/Switch.tsx', true],
    ['pages/WhereElse.tsx', true],
  ])('are built with Section in %s', (path, page) => {
    expect(source(path)).toContain('<Section')
    expect(source(path)).not.toMatch(/<(h[2-4]|section)\b/)
    const sections = tags(source(path), /<Section\b/g)
    expect(sections.filter((tag) => /^<Section\s+page\s/.test(tag))).toHaveLength(
      page ? sections.length : 0
    )
    // The action of a section is never the filled button (BTN-11).
    expect(sections.filter((tag) => tag.includes('btn--primary'))).toEqual([])
  })
})

describe('links to the guide (FORM-16)', () => {
  it('are HelpLink, with the addresses of shared/help.ts', () => {
    expect(found(/href=[^>]*(HELP_URL|GUIDES|github\.io\/arciva|arciva\/blob\/)/g)).toEqual({
      'components/HelpLink.tsx': 1,
    })
    expect(found(/github\.io\/arciva|JoMe92\/arciva\/blob\//g)).toEqual({})
  })
})

describe('the radius of a card (SHAPE-1)', () => {
  it('leaves the corners of fields and native colour inputs to the design system (D40)', () => {
    const wrong = counted(
      (text) =>
        tags(text, /<(input|textarea|select|SourceSelect)\b/g)
          .filter((tag) => FIELD.test(tag) || tag.includes('type="color"'))
          .filter((tag) => /\brounded\b|borderRadius|border-radius/.test(tag)).length
    )
    expect(wrong).toEqual({})
  })

  it('is called rounded-card, not rounded-2xl', () => {
    expectNoMoreThan(found(/\brounded-2xl\b/g), {
      // Others change these files. Replace the word there afterwards.
      'features/workspace/components/ImportDialog.tsx': 3,
    })
  })
})
