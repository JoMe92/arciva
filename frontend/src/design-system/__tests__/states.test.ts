// @vitest-environment node
import { sourceFiles } from '../../shared/__tests__/sourceFiles'
import { describe, expect, it } from 'vitest'

/* Keeps D121 to D127 of docs/design-system/findings.md from coming back: one form for a
   state, for waiting, for what is empty and for what is selected. */

const SOURCES = sourceFiles(
  import.meta.glob(['/src/**/*.tsx', '!/src/**/__tests__/**', '!/src/design-system/**'], {
    query: '?raw',
  })
)
const source = (path: string) => {
  const text = SOURCES[`/src/${path}`]
  if (text === undefined) throw new Error(`${path} is gone: take it out of this test`)
  return text
}

/** How often something is in each file, without those where it is not. */
const places = (count: (text: string) => number) =>
  Object.fromEntries(
    Object.entries(SOURCES)
      .map(([path, text]): [string, number] => [path.replace('/src/', ''), count(text)])
      .filter(([, found]) => found)
  )

/** Files that others changed at the same time. A number may only become smaller. */
const expectNoMoreThan = (found: Record<string, number>, left: Record<string, number>) => {
  const more = Object.entries(found).filter(([path, count]) => count > (left[path] ?? 0))
  expect(more).toEqual([])
}

/** Classes that stand together, in quotes of any kind. */
const classLists = (text: string) => text.match(/(["'`])(?:(?!\1)[^\n])*\1/g) ?? []

describe('badges', () => {
  it('on a photo are `.badge--photo` (FB-15)', () => {
    const pills = places(
      (text) =>
        classLists(text).filter(
          (list) =>
            /\bbg-(black\/|photo-control)/.test(list) &&
            /\brounded(-full)?\b/.test(list) &&
            // Without a room of its own for words, it is a button, a mark or a handle.
            /\bpx-/.test(list) &&
            /\btext-(xs|sm|caption|footnote|\[1\dpx\])/.test(list)
        ).length
    )
    expectNoMoreThan(pills, {
      'features/hub/components/AssetTile.tsx': 4,
      'features/workspace/components/Views.tsx': 1,
      // A button.
      'features/workspace/components/CompareButton.tsx': 1,
    })
  })

  it('of the AI and with a number stand on `.badge` (FB-15)', () => {
    expect(source('features/ai/suggestions.tsx')).toContain('badge badge--ai')
    const own = places((text) => (text.match(/border-dashed[^"'`\n]*rounded-full/g) ?? []).length)
    expect(own).toEqual({})
    const counts = places((text) => (text.match(/function (CountBadge|Badge)\(/g) ?? []).length)
    expect(counts).toEqual({ 'features/workspace/components/Common.tsx': 2 })
    expect(
      source('features/workspace/components/Common.tsx').match(/className=\{`badge /g)
    ).toHaveLength(2)
  })
})

describe('waiting', () => {
  it('shows a known length with <progress>, not with a div that grows (FB-3)', () => {
    const grown = places((text) => (text.match(/style=\{\{\s*width: `\$\{[^`]*%`/g) ?? []).length)
    expectNoMoreThan(grown, {})
    const bars = places(
      (text) =>
        (text.match(/<div\b[^>]*role="progressbar"[^>]*>/g) ?? []).filter(
          (tag) => !tag.includes('progress-unknown')
        ).length
    )
    expectNoMoreThan(bars, {})
  })

  it('never leaves <progress> without a value: it would look empty (FB-3)', () => {
    const empty = places(
      (text) =>
        (text.match(/<progress\b[\s\S]*?\/>/g) ?? []).filter(
          (tag) => !/\bvalue=/.test(tag) || /undefined/.test(tag)
        ).length
    )
    expect(empty).toEqual({})
  })

  it('uses shared feedback while pages and lists load (FB-14)', () => {
    for (const path of [
      'components/modals/FilmDataDialog.tsx',
      'components/modals/PhotoPlaceDialog.tsx',
      'components/modals/PhotoTextsDialog.tsx',
      'features/color/ChartFinder.tsx',
      'features/creations/MusicDialog.tsx',
      'features/galleries/GallerySelectionDialog.tsx',
      'features/hub/components/AddToProjectDialog.tsx',
      'features/workspace/MergeDialog.tsx',
      'pages/ColorProfiles.tsx',
      'pages/CreationEditor.tsx',
      'pages/Creations.tsx',
      'pages/Devices.tsx',
      'pages/FilmProfile.tsx',
      'pages/Galleries.tsx',
      'pages/People.tsx',
      'pages/Person.tsx',
      'pages/PhotoMap.tsx',
      'pages/Share.tsx',
      'pages/Similar.tsx',
      'pages/Trash.tsx',
    ])
      expect(source(path), path).toMatch(/<Loading>\{t\('/)

    // Where else waits for a comparison, which can take longer than a page load.
    expect(source('pages/WhereElse.tsx')).toContain('<ProgressState')

    // Long lists show progress alongside placeholders for their tiles.
    const progressLabel = /<ListProgress\s+label=\{(?:t|say)\('Loading/g
    for (const path of [
      'pages/ProjectIndex.tsx',
      'features/workspace/components/LoadingPhotos.tsx',
    ])
      expect(source(path), path).toMatch(progressLabel)
    expect(source('pages/ProjectIndex.tsx')).toContain('<ProjectTileSkeleton')
    expect(source('features/workspace/ProjectWorkspace.tsx')).toContain('<PhotoGridSkeleton')

    const own = places((text) => {
      const all = text.match(/\b(t|say)\('Loading/g) ?? []
      const shared = text.match(/<Loading\b[^>]*>\s*\{t\('Loading/g) ?? []
      const progress = text.match(progressLabel) ?? []
      return all.length - shared.length - progress.length
    })
    expectNoMoreThan(own, {
      'components/Splash.tsx': 1,
      // The bar of a model, and the number below it.
      'components/WorkMessage.tsx': 2,
      // The word of a sign.
      'features/devices/DeviceMap.tsx': 1,
      'features/hub/ImageHubBrowser.tsx': 2,
      'features/hub/components/DateTree.tsx': 2,
      // On the dark ground of a photo, where the muted grey of `Loading` cannot be read.
      'features/hub/components/OneByOne.tsx': 1,
      // The button that was pressed.
      'features/phone/SavingRow.tsx': 1,
      // The button for more of them.
      'features/hub/components/ProjectList.tsx': 1,
      'features/workspace/components/InspectorPanel.tsx': 1,
      // A line beside the button that zooms, while the tool stays usable.
      'features/workspace/grain/GrainFilms.tsx': 1,
      'features/workspace/components/MobileComponents.tsx': 1,
      'features/workspace/components/Sidebar.tsx': 2,
    })
  })

  it('is not over while a question waits for the network (FB-18)', () => {
    // `isLoading` is false then, and the page would say that there is nothing.
    const used = places((text) => (text.match(/(\.|^\s*|, |\{ )isLoading\b(?!=)/gm) ?? []).length)
    expect(used).toEqual({
      // Only the name of a property, which gets `isPending`.
      'features/hub/components/ProjectList.tsx': 2,
    })
  })

  it('has one part for filters that hide everything (FB-12)', () => {
    const own = places((text) => (text.match(/function NoResults\(/g) ?? []).length)
    expect(own).toEqual({ 'components/NoResults.tsx': 1 })
    expect(source('pages/Share.tsx')).toContain('<EmptyState')
  })

  it('begin at the top without enough room, instead of being cut there', () => {
    for (const name of ['EmptyState', 'ProgressState'])
      expect(source(`components/${name}.tsx`), name).toContain('className="m-auto flex')
  })
})

describe('selected photos', () => {
  const PAGES = ['features/things/PhotoTile.tsx', 'pages/Similar.tsx']

  it('have the mark of `SelectMark` and a border (SEL-4)', () => {
    for (const path of PAGES) {
      expect(source(path), path).toContain('<SelectMark selected={')
      expect(source(path), path).toContain("? 'ring-2 ring-primary' : ''")
    }
    // A ring of the button itself would lie below the photo.
    expect(source('features/hub/components/AssetTile.tsx')).toContain('after:ring-inset')
    // The grid of a phone and the filmstrip, where the photo that is shown looks different.
    const views = source('features/workspace/components/Views.tsx')
    expect(views.match(/selected \? SELECTED_FRAME : ''/g)).toHaveLength(2)
    expect(views).toContain('<SelectMark selected />')
    const marks = places(
      (text) =>
        classLists(text).filter((list) =>
          /rounded-full border-2 border-(white|on-photo) shadow/.test(list)
        ).length
    )
    expectNoMoreThan(marks, {
      'components/SelectMark.tsx': 1,
      // The handle of a corner.
      'features/color/ChartPhoto.tsx': 1,
      'features/workspace/components/ImportDialog.tsx': 1,
    })
  })

  it('are called "selected", with their number (SEL-8)', () => {
    /** What `t` and its relatives are asked for, without the values in it. */
    const texts = (text: string) =>
      [...text.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)]
        .map(([, words]) => words)
        .filter((words) => /[ {]|^[A-Z]/.test(words))
        .map((words) => words.replace(/\{\w+\}/g, ''))
    const old = places(
      (text) => texts(text).filter((words) => /\b(chosen|marked)\b/i.test(words)).length
    )
    for (const path of [
      ...PAGES,
      'features/hub/components/SimilarViewer.tsx',
      'pages/Galleries.tsx',
      'visitor/Dialogs.tsx',
      'visitor/Viewer.tsx',
      'visitor/VisitorPage.tsx',
    ])
      expect(old[path], path).toBeUndefined()
    // Photos that are marked as picks: that is a rating, not a selection.
    expect(old['features/galleries/GallerySelectionDialog.tsx']).toBeLessThanOrEqual(1)
  })

  it('have what is done with them in one part (SEL-7, SEL-8)', () => {
    for (const path of ['pages/Similar.tsx', 'pages/WhereElse.tsx']) {
      expect(source(path), path).toMatch(/<SelectedAtTop \{/)
      expect(source(path), path).toMatch(/<SelectedAtBottom \{/)
    }
  })
})
