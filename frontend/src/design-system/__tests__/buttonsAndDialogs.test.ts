// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'

/* Keeps D97 to D105 of docs/design-system/findings.md from coming back:
   buttons from the shared classes, and one form for the end of a dialog. */

const SOURCES = sourceFiles(
  import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**'], { query: '?raw' })
)
const CSS = import.meta.glob<string>(['/src/index.css', '/src/design-system/*.css'], {
  query: '?raw',
  import: 'default',
  eager: true,
})
const source = (path: string) => {
  const text = SOURCES[`/src/${path}`]
  if (text === undefined) throw new Error(`${path} is gone: take it out of this test`)
  return text
}

/** The files whose buttons were repaired. A new button there is a shared one. */
const FILES = [
  'components/ActiveFilters.tsx',
  'components/DeleteQuestion.tsx',
  'components/DialogHeader.tsx',
  'components/FreeSpaceDialog.tsx',
  'components/NewVersion.tsx',
  'components/OwnerQuestions.tsx',
  'components/StateHint.tsx',
  'components/modals/ModalShell.tsx',
  'components/modals/ProjectFields.tsx',
  'components/modals/ProjectSettingsDialog.tsx',
  'features/agent/AgentChats.tsx',
  'features/agent/AgentPanel.tsx',
  'features/ai/SearchSettings.tsx',
  'features/auth/NewDeviceNotice.tsx',
  'features/creations/FilmPreview.tsx',
  'features/creations/MusicDialog.tsx',
  'features/creations/PageOverview.tsx',
  'features/devices/ConnectDialog.tsx',
  'features/devices/HelperCard.tsx',
  'features/devices/StorageCard.tsx',
  'features/devices/TakenOverNotice.tsx',
  'features/galleries/GallerySelectionDialog.tsx',
  'features/galleries/ShareGalleryDialog.tsx',
  'features/hub/components/ImportQueueDialog.tsx',
  'features/hub/components/ProjectPicker.tsx',
  'features/hub/components/SimilarViewer.tsx',
  'features/things/PhotoTile.tsx',
  'features/things/ThingDialog.tsx',
  'features/workspace/components/CompareDialog.tsx',
  'features/workspace/components/CropControls.tsx',
  'features/workspace/components/ImportFromLibrary.tsx',
  'features/workspace/components/LooksTool.tsx',
  'features/workspace/components/Slideshow.tsx',
  'features/workspace/components/VersionsTool.tsx',
  'pages/ColorProfiles.tsx',
  'features/auth/ConnectForm.tsx',
  'pages/CreationEditor.tsx',
  'pages/People.tsx',
  'pages/Person.tsx',
  'pages/Similar.tsx',
  'pages/Switch.tsx',
  'shared/components/VideoPlayer.tsx',
]

/**
 * Buttons that are none of the shared ones, with the reason. A number may only
 * become smaller: whoever adds a button takes a shared class.
 */
const OWN: Record<string, [count: number, why: string]> = {
  'components/modals/ProjectSettingsDialog.tsx': [1, 'the pictures to choose the cover from'],
  'features/agent/AgentPanel.tsx': [
    4,
    'send and stop, which are filled circles in the field; the cross on an attached picture of 64 px; the examples, which are sentences of several lines',
  ],
  'features/creations/PageOverview.tsx': [1, 'the picture of a page'],
  'features/hub/components/SimilarViewer.tsx': [1, 'the small pictures of the group'],
  'features/things/PhotoTile.tsx': [1, 'the tile of a photo'],
  'features/workspace/components/CompareDialog.tsx': [
    3,
    'stars, pick and reject, which carry their colour as in the bar for ratings',
  ],
  'features/workspace/components/LooksTool.tsx': [1, 'the picture of a look'],
  'pages/Similar.tsx': [2, 'the tile of a photo and its mark for selecting'],
}

const SHARED = /\b(btn|icon-button|chip|nav-link|color-swatch|choice-tile)\b/

/** Every opening tag of a button, also when an arrow function in it has a ">". */
function buttons(text: string): string[] {
  const tags: string[] = []
  for (const { index } of text.matchAll(/<button\b/g)) {
    let depth = 0
    let end = index
    for (; end < text.length; end++) {
      const sign = text[end]
      if (sign === '{') depth++
      else if (sign === '}') depth--
      else if (sign === '>' && depth === 0) break
    }
    tags.push(text.slice(index, end))
  }
  return tags
}

/** What a button looks like: its classes, and those of the constants it names,
 * which are written in one line or in the one below. */
function classes(tag: string, text: string): string {
  const own = tag.match(/className=(?:"([^"]*)"|\{([\s\S]*)\})/)
  if (!own) return ''
  const written = own[1] ?? own[2].replace(/\}\s+[\w-]+=[\s\S]*$/, '')
  const named = [...written.matchAll(/\b[A-Za-z_]\w*\b/g)].flatMap(([name]) => {
    const constant = text.match(new RegExp(`const ${name} =([^\\n]*(?:\\n[^\\n]*)?)`))
    return constant ? [constant[1]] : []
  })
  return [written, ...named].join(' ')
}

const ownButtons = (path: string) => {
  const text = source(path)
  return buttons(text).filter((tag) => !SHARED.test(classes(tag, text))).length
}

describe('buttons', () => {
  it('give every literal button class list one role, independent of size (BTN-2)', () => {
    // Computed roles, e.g. the decision between a normal and a destructive footer,
    // are checked where those buttons are rendered.
    const wrong = Object.entries(SOURCES).flatMap(([path, text]) =>
      [...text.matchAll(/\bclassName=(["'])(.*?)\1/g)].flatMap(([, , className]) => {
        const names = className.split(/\s+/)
        const modifiers = names.filter((name) => name.startsWith('btn--'))
        if (!names.includes('btn') && !modifiers.length) return []
        const roles = modifiers.filter((name) => name !== 'btn--compact')
        return names.includes('btn') && !names.includes('icon-button') && roles.length === 1
          ? []
          : [`${path}: ${className}`]
      })
    )
    expect(wrong).toEqual([])
  })

  it('marks a pressed button without moving its label or using the focus ring (BTN-9)', () => {
    // jsdom reads the rules, but skips them inside a cascade layer.
    const style = document.createElement('style')
    const [, layer] = CSS['/src/design-system/components.css'].split('@layer components {')
    style.textContent = layer.slice(0, layer.search(/^}/m))
    const button = document.createElement('button')
    document.head.append(style)
    document.body.append(button)
    try {
      button.focus()
      for (const name of [
        'btn btn--secondary',
        'btn btn--plain',
        'icon-button',
        'icon-button icon-button--plain',
      ]) {
        button.className = name
        button.setAttribute('aria-pressed', 'false')
        const idle = getComputedStyle(button)
        button.setAttribute('aria-pressed', 'true')
        const chosen = getComputedStyle(button)
        expect(chosen.boxShadow, name).toContain('inset')
        expect(chosen.boxShadow, name).not.toBe(idle.boxShadow)
        expect(chosen.borderWidth, name).toBe(idle.borderWidth)
        expect(chosen.outline, name).toContain('var(--focus)')
        expect(chosen.outline, name).toBe(idle.outline)
      }
    } finally {
      button.remove()
      style.remove()
    }
  })

  it('are shared ones in the repaired files, but for the ones with a reason (BTN-2)', () => {
    const found = Object.fromEntries(
      FILES.map((path) => [path, ownButtons(path)]).filter(([, count]) => count)
    )
    const allowed = Object.fromEntries(Object.entries(OWN).map(([path, [count]]) => [path, count]))
    expect(found).toEqual(allowed)
    expect(Object.values(OWN).every(([, why]) => why.length > 10)).toBe(true)
  })

  it('close news and notices with the plain round button (BTN-2)', () => {
    for (const path of ['components/NoticeBar.tsx', 'components/PageNotices.tsx']) {
      expect(source(path), path).toContain('className="icon-button icon-button--plain"')
      expect(source(path), path).not.toContain('×')
    }
  })

  it('that are round can be changed by `.wide-bar` and by utilities (D105)', () => {
    // Outside of a layer it would win against both.
    expect(CSS['/src/index.css']).not.toContain('.icon-button')
    const [, layer] = CSS['/src/design-system/components.css'].split('@layer components {')
    const round = layer.slice(0, layer.search(/^}/m))
    expect(round).toMatch(/\n {2}\.icon-button \{/)
    expect(round.indexOf('\n  .icon-button {')).toBeLessThan(
      round.indexOf('.wide-bar .icon-button {')
    )
  })

  it('are never filled in a card or in a panel beside the page (BTN-1)', () => {
    const filled = [
      'features/agent/AgentChats.tsx',
  'features/agent/AgentPanel.tsx',
      'features/devices/HelpAnother.tsx',
      'features/devices/HelperCard.tsx',
      'features/devices/StorageCard.tsx',
      'features/workspace/components/LooksTool.tsx',
      'features/workspace/components/VersionsTool.tsx',
    ].filter((path) => /btn--primary/.test(source(path)))
    expect(filled).toEqual([])
  })

  it('always say that they do not send a form', () => {
    const without = FILES.flatMap((path) =>
      buttons(source(path))
        .filter((tag) => !/\btype=/.test(tag))
        .map((tag) => `${path}: ${tag.slice(0, 60)}`)
    )
    expect(without).toEqual([])
  })

  it('are never filled in news above the page (BTN-12)', () => {
    const users = Object.entries(SOURCES).filter(
      ([path, text]) => text.includes('<PageNotice') && !path.endsWith('/PageNotices.tsx')
    )
    expect(users.length).toBeGreaterThan(3)
    const filled = users.filter(([, text]) =>
      (text.match(/<PageNotice\b[\s\S]*?<\/PageNotice>/g) ?? []).some((notice) =>
        /btn--(primary|danger)\b(?!-)/.test(notice)
      )
    )
    expect(filled.map(([path]) => path)).toEqual([])
    // "Only look" did what the cross does.
    expect(source('features/devices/TakenOverNotice.tsx')).not.toMatch(/<button/)
  })

  it('do not delete with a filled button outside of a footer (BTN-3, BTN-13)', () => {
    const filled = FILES.filter((path) => /btn--danger\b(?!-)/.test(source(path)))
    // The footer of `ModalShell`, which a dialog asks for with `danger`.
    expect(filled).toEqual(['components/modals/ModalShell.tsx'])
    for (const path of [
      'features/galleries/DeleteGalleryDialog.tsx',
      'components/FreeSpaceDialog.tsx',
    ])
      expect(source(path)).toMatch(/\n +danger\n/)
    // `SelectedPhotos.tsx` draws what is `danger` without filling it.
    expect(source('pages/Similar.tsx')).toMatch(/Move to trash'\),[^}]*\bdanger: true/)
    expect(source('components/SelectedPhotos.tsx')).toContain("danger ? 'btn--danger-plain'")
  })

  it('ask in place with DeleteQuestion before something is gone for good (BTN-13)', () => {
    for (const path of [
      'features/ai/SearchSettings.tsx',
      'features/creations/MusicDialog.tsx',
      'features/workspace/components/LooksTool.tsx',
      'features/workspace/components/VersionsTool.tsx',
    ]) {
      expect(source(path), path).toContain('<DeleteQuestion')
      expect(source(path), path).not.toMatch(/\{t\('Keep'\)\}/)
    }
  })

  it('empty the filters quietly, and do not call it "Reset filters" (D100, D68)', () => {
    const old = Object.entries(SOURCES).filter(([, text]) => text.includes("'Reset filters'"))
    expect(old.map(([path]) => path)).toEqual([])
    // The specifications `photo-library` and `project-photo-list` name "Clear all".
    expect(source('components/ActiveFilters.tsx')).toMatch(
      /className="btn btn--plain btn--compact whitespace-nowrap"\s*>\s*\{t\('Clear all'\)/
    )
    expect(source('components/NoResults.tsx')).toMatch(
      /className="btn btn--plain">\s*\{t\('Clear filters'\)/
    )
  })
})

describe('dialogs', () => {
  it('get their "×" from DialogHeader, as a round button (DLG-6)', () => {
    const [close] = buttons(source('components/DialogHeader.tsx'))
    expect(close).toMatch(/className="icon-button"/)
    expect(close).toMatch(/aria-label=\{closeLabel\}/)
    expect(close).toMatch(/title=\{closeLabel\}/)
  })

  it('that save themselves end with "Done" from ModalShell (DLG-10)', () => {
    const done = [
      'components/modals/ProjectSettingsDialog.tsx',
      'features/auth/NewDeviceNotice.tsx',
      'features/creations/PageOverview.tsx',
      'features/devices/ConnectDialog.tsx',
      'features/galleries/GallerySelectionDialog.tsx',
      'features/galleries/SharedGalleryDialog.tsx',
      'features/hub/components/ImportQueueDialog.tsx',
      'features/things/ThingDialog.tsx',
      'features/workspace/PrintDialog.tsx',
      'pages/Person.tsx',
    ]
    // No "Close" in a footer, no "Done" that the dialog wrote itself or filled.
    expect(done.filter((path) => /t\('Close'\)/.test(source(path)))).toEqual([])
    expect(done.filter((path) => /primaryLabel=\{t\('Done'\)\}/.test(source(path)))).toEqual([])
    const own = done.filter((path) => !/\n +done\n| done>/.test(source(path)))
    // It says "Try again" while a change did not arrive.
    expect(own).toEqual(['components/modals/ProjectSettingsDialog.tsx'])
    expect(source(own[0])).toMatch(/className="btn btn--secondary"\s*>\s*\{[^}]*t\('Done'\)/)
  })

  it('name the menu of a row after the row, and delete with the bin (MENU-11, MENU-1)', () => {
    const names = Object.entries(SOURCES).filter(([, text]) => /'More for \{name\}'/.test(text))
    expect(names.map(([path]) => path)).toEqual([])
    // `ListRow` names the menu, and gives deleting a group of its own.
    expect(source('components/List.tsx')).toMatch(/label=\{t\('Actions for \{name\}'/)
    expect(source('pages/ColorProfiles.tsx')).toMatch(
      /label: t\('Delete…'\),\s*danger: true,\s*icon: <TrashIcon/
    )
    for (const path of ['features/devices/HelperCard.tsx', 'features/devices/StorageCard.tsx']) {
      expect(source(path)).toMatch(/label=\{t\('Actions for \{name\}'/)
      expect(source(path)).toMatch(
        /label: t\('(Remove|Delete)…'\),\s*separated: true,\s*icon: <TrashIcon/
      )
    }
  })

  it('are announced with "…" by the entry that opens them (MENU-3, D208)', () => {
    const names =
      'Change capture date|Change place|Title and keywords|Film data|Change film data|' +
      'Kind of photo|Merge to HDR|Merge to panorama|Social media image|Print|' +
      'New collage, book or film|Connect a computer|Connect a storage|Connect another'
    // An entry has a `label`, a button its text, and the title of a dialog is neither.
    const silent = new RegExp(`(label: |^\\s+\\{)t\\('(${names})'\\)`, 'gm')
    const found = Object.entries(SOURCES).flatMap(([path, text]) =>
      [...text.matchAll(silent)].map((match) => `${path}: ${match[2]}`)
    )
    expect(found).toEqual([])
  })

  it('go back from a view of the whole window with one arrow (DLG-11)', () => {
    for (const [path, label] of [
      ['features/hub/components/SimilarViewer.tsx', 'Back to the groups'],
      ['features/workspace/components/CompareDialog.tsx', 'Back to the project'],
    ]) {
      const text = source(path)
      const back = buttons(text).find((tag) => tag.includes(`aria-label={t('${label}')}`))
      expect(back, path).toBeDefined()
      expect(classes(back as string, text), path).toMatch(/icon-button icon-button--photo/)
      expect(back, path).toContain(`title={t('${label}')}`)
    }
    // What plays by itself ends with "Close".
    for (const path of [
      'features/workspace/components/Slideshow.tsx',
      'features/creations/FilmPreview.tsx',
    ])
      expect(source(path)).toMatch(/className="btn btn--photo">\s*\{t\('Close'\)\}/)
  })
})
