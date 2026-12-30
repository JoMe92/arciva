import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render as renderPlain, screen } from '@testing-library/react'
import { createRef, type ReactElement } from 'react'
import { vi } from 'vitest'
import AnalysisStatus from '../../ai/AnalysisStatus'
import { AI_KEY } from '../../ai/useAi'
import { DEFAULT_WIDTH, setAgentWidth } from '../../agent/agentSize'
import { setAgentOpen } from '../../agent/agentStore'
import { PhoneFilters, TopBar } from '../components/TopBar'
import * as library from '../../../shared/library'
import german from '../../../locales/de'
import { setTexts } from '../../../shared/i18n'
import { type WorkspaceFilterControls } from '../types'
import { ThemeProvider } from '../../../shared/theme'

const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } })
const render = (node: ReactElement) =>
  renderPlain(node, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })

const createFilterControls = (): WorkspaceFilterControls => ({
  minStars: 0,
  setMinStars: vi.fn(),
  filterColor: 'Any',
  setFilterColor: vi.fn(),
  showJPEG: true,
  setShowJPEG: vi.fn(),
  showRAW: true,
  setShowRAW: vi.fn(),
  showVideos: true,
  setShowVideos: vi.fn(),
  showExports: true,
  source: undefined,
  setSource: vi.fn(),
  hasPhonePhotos: false,
  setShowExports: vi.fn(),
  onlyPicked: false,
  setOnlyPicked: vi.fn(),
  hideRejected: false,
  setHideRejected: vi.fn(),
  dateFilterActive: false,
  selectedDateLabel: null,
  clearDateFilter: vi.fn(),
  finder: { search: '', meaning: {} } as WorkspaceFilterControls['finder'],
  resultCount: 0,
})

const mockMatchMedia = () => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

const baseProps = {
  projectName: 'Test Project',
  onBack: vi.fn(),
  onRename: vi.fn(),
  renamePending: false,
  renameError: null,
  onChangeView: vi.fn(),
  gridSize: 160,
  minGridSize: 120,
  onGridSizeChange: vi.fn(),
  filters: createFilterControls(),
  filterCount: 0,
  filterButtonRef: createRef<HTMLButtonElement>(),
  onResetFilters: vi.fn(),
  stackPairsEnabled: false,
  onToggleStackPairs: vi.fn(),
  stackTogglePending: false,
  selectedCount: 3,
  onOpenImport: vi.fn(),
  onOpenExport: vi.fn(),
  onOpenSettings: vi.fn(),
} as const

describe('TopBar layout', () => {
  beforeEach(mockMatchMedia)

  const bar = (
    <ThemeProvider>
      <TopBar {...baseProps} view="grid" layout="desktop" />
    </ThemeProvider>
  )
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const renderGrid = (layout: 'desktop' | 'mobile') => {
    vi.stubGlobal('innerWidth', layout === 'mobile' ? 390 : 1440)
    render(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" layout={layout} />
        {layout === 'mobile' ? (
          <PhoneFilters
            triggerRef={baseProps.filterButtonRef}
            controls={baseProps.filters}
            count={0}
            onReset={baseProps.onResetFilters}
          />
        ) : null}
      </ThemeProvider>
    )
  }

  it.each([
    [1600, 'Assistant', 'Export3'],
    [1440, '', 'Export3'],
    [1280, '', 'Export3'],
  ])('has words where there is room for the name of the project (%s px)', (width, ...words) => {
    vi.stubGlobal('innerWidth', width)
    client.setQueryData(AI_KEY, { installed: true, enabled: true })
    render(bar)
    expect(
      [/^Assistant/, /^Export/].map((name) => screen.getByRole('button', { name }).textContent)
    ).toEqual(words)
    expect(screen.getByText('Export')).not.toHaveClass('sr-only')
    client.removeQueries({ queryKey: AI_KEY })
  })

  it.each([1280, 1440, 1600])(
    'keeps the German project name and the full action names at %s px (LAY-11)',
    (width) => {
      vi.stubGlobal('innerWidth', width)
      setTexts(german.texts)
      const projectName = 'Studio Sommer 2025'
      try {
        render(
          <ThemeProvider>
            <TopBar
              {...baseProps}
              projectName={projectName}
              view="grid"
              onQuickFix={vi.fn()}
              onShareGallery={vi.fn()}
            />
          </ThemeProvider>
        )
        for (const name of ['Auto – automatische Korrekturen', 'Teilen und drucken']) {
          const action = screen.getByRole('button', { name })
          expect(action).toHaveAttribute('title', name)
          expect(Boolean(action.querySelector('.sr-only'))).toBe(width < 1400)
        }
        const add = screen.getByRole('button', { name: 'Fotos in dieses Projekt importieren' })
        expect(Boolean(add.textContent)).toBe(width >= 1600)
        fireEvent.click(screen.getByRole('button', { name: projectName }))
        expect(screen.getByRole('textbox', { name: 'Projektname' })).toHaveValue(projectName)
      } finally {
        setTexts({})
      }
    }
  )

  it('keeps the name of the project rather than words', () => {
    vi.stubGlobal('innerWidth', 1024)
    render(bar)
    expect(screen.getByText('Export')).toHaveClass('sr-only')
  })

  it('marks applied filters separately from the open dialog (BTN-2)', () => {
    const { rerender } = render(bar)
    expect(screen.getByTestId('topbar-filters')).not.toHaveAttribute('data-active')
    rerender(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" layout="desktop" filterCount={2} />
      </ThemeProvider>
    )
    const filters = screen.getByTestId('topbar-filters')
    expect(filters).toHaveClass('btn', 'btn--secondary')
    expect(filters).toHaveAttribute('data-active')
    expect(filters).toHaveAttribute('aria-expanded', 'false')
  })

  it.each(['desktop', 'mobile'] as const)(
    'takes / straight to the photo search on %s (D62)',
    (layout) => {
      renderGrid(layout)
      const filters = screen.getByRole('button', { name: 'Filters' })
      expect(filters).toHaveAttribute('aria-keyshortcuts', '/')
      expect(filters).toHaveAccessibleDescription('Search photos (/)')
      filters.focus()
      fireEvent.keyDown(filters, { key: '/' })
      const search = screen.getByRole('searchbox', { name: 'Search photos' })
      expect(search).toHaveFocus()
      expect(filters).toHaveAttribute('aria-controls', screen.getByRole('dialog').id)
      expect(filters).toHaveAttribute('aria-expanded', 'true')
      fireEvent.keyDown(search, { key: 'Escape' })
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(filters).toHaveFocus()
      expect(filters).toHaveAttribute('aria-expanded', 'false')

      fireEvent.click(filters)
      const dialog = screen.getByRole('dialog', { name: 'Filters' })
      fireEvent.keyDown(dialog, { key: '/' })
      expect(dialog).toHaveFocus()
    }
  )

  it.each(['desktop', 'mobile'] as const)(
    'offers filters without advertising or intercepting / without a server on %s',
    (layout) => {
      vi.spyOn(library, 'canDo').mockReturnValue(false)
      renderGrid(layout)
      const filters = screen.getByRole('button', { name: 'Filters' })
      expect(filters).not.toHaveAttribute('aria-keyshortcuts')
      expect(filters).not.toHaveAttribute('aria-description')
      expect(fireEvent.keyDown(filters, { key: '/' })).toBe(true)
      expect(screen.queryByRole('dialog')).toBeNull()
      fireEvent.click(filters)
      expect(screen.getByRole('group', { name: 'Minimum rating' })).toBeInTheDocument()
      expect(screen.queryByRole('searchbox')).toBeNull()
    }
  )

  it('leaves / alone over an open photo on the phone (D62)', () => {
    render(
      <ThemeProvider>
        <TopBar {...baseProps} view="detail" layout="mobile" photoPosition="1 of 3" />
      </ThemeProvider>
    )
    expect(screen.queryByRole('button', { name: 'Filters' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Import photos into this project' })).toBeNull()
    fireEvent.keyDown(document.body, { key: '/' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it.each([false, true])('fits the slider and assistant to the grid header (chat open: %s)', (open) => {
    vi.stubGlobal('innerWidth', 1279 + (open ? DEFAULT_WIDTH : 0))
    client.setQueryData(AI_KEY, { installed: true, enabled: true })
    setAgentWidth(DEFAULT_WIDTH)
    setAgentOpen(open)
    const { unmount } = render(bar)
    const size = () => screen.queryByRole('slider', { name: 'Thumbnail size' })
    const assistant = () => screen.getByRole('button', { name: 'Assistant' })
    try {
      expect(size()).toBeNull()
      vi.stubGlobal('innerWidth', window.innerWidth + 1)
      fireEvent(window, new Event('resize'))
      expect(size()).toBeInTheDocument()
      expect(assistant().textContent).toBe('')
      vi.stubGlobal('innerWidth', window.innerWidth + 319)
      fireEvent(window, new Event('resize'))
      expect(assistant().textContent).toBe('')
      vi.stubGlobal('innerWidth', window.innerWidth + 1)
      fireEvent(window, new Event('resize'))
      expect(assistant()).toHaveTextContent('Assistant')
    } finally {
      unmount()
      setAgentOpen(false)
      client.removeQueries({ queryKey: AI_KEY })
    }
  })

  it('offers the size control only in the grid', () => {
    vi.stubGlobal('innerWidth', 1440)
    const { rerender } = render(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" />
      </ThemeProvider>
    )
    const size = screen.getByRole('slider', { name: 'Thumbnail size' })
    expect(size).toHaveAttribute('aria-valuetext', '160 px')
    fireEvent.change(size, { target: { value: '50' } })
    expect(baseProps.onGridSizeChange).toHaveBeenCalledWith(180)

    rerender(
      <ThemeProvider>
        <TopBar {...baseProps} view="detail" />
      </ThemeProvider>
    )
    expect(screen.queryByLabelText('Thumbnail size')).not.toBeInTheDocument()
  })

  it('keeps every secondary action reachable from the mobile menu', () => {
    const onOpenSocialExport = vi.fn()
    render(
      <ThemeProvider>
        <TopBar
          {...baseProps}
          view="grid"
          layout="mobile"
          onQuickFix={vi.fn()}
          onOpenSocialExport={onOpenSocialExport}
          onLogout={vi.fn()}
          onCopyEdits={vi.fn()}
          onPasteEdits={vi.fn()}
          onTurn={vi.fn()}
          onUpright={vi.fn()}
          onChangeDate={vi.fn()}
          onChangeTexts={vi.fn()}
          onToProject={vi.fn()}
          onRemove={vi.fn()}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    const names = Array.from(screen.getByRole('menu').querySelectorAll('button')).map(
      (item) => item.dataset.menuLabel
    )
    expect(names).toEqual([
      'Auto',
      'Social media image…',
      'Copy edits',
      'Paste edits to 3 photos',
      'Turn left',
      'Turn right',
      'Turn upright',
      'Change capture date…',
      'Title and keywords…',
      'Add 3 photos to project…',
      'New project from 3 photos…',
      'Stack RAW and JPEG pairs',
      'Next photo after rating',
      'Settings',
      'User guide',
      'Log out',
      'Remove from project',
      'Move to trash',
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Social media image…' }))
    expect(onOpenSocialExport).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  describe('MENU-5: an open project photo on a phone', () => {
    const photo = {
      ...baseProps,
      view: 'detail',
      layout: 'mobile',
      photoPosition: '1 of 23',
      selectedCount: 1,
      shownCount: 23,
      onQuickFix: vi.fn(),
      keepOnPhone: { label: 'Keep on this phone', disabled: false, onSelect: vi.fn() },
      onSlideshow: vi.fn(),
      onOpenSocialExport: vi.fn(),
      onCompose: vi.fn(),
      onPrint: vi.fn(),
      onShareGallery: vi.fn(),
      onCopyEdits: vi.fn(),
      onTurn: vi.fn(),
      onUpright: vi.fn(),
      onChangeDate: vi.fn(),
      onChangePlace: vi.fn(),
      onChangeTexts: vi.fn(),
      onToProject: vi.fn(),
      onRemove: vi.fn(),
    } as const
    const labels = () => {
      const menu = screen.getByRole('menu')
      expect(menu.querySelector('[aria-haspopup="menu"]')).toBeNull()
      return Array.from(menu.querySelectorAll('button'), (item) => item.dataset.menuLabel)
    }
    const press = (key: string, shiftKey = false) =>
      fireEvent.keyDown(document.activeElement!, { key, shiftKey })

    beforeEach(() => {
      vi.stubGlobal('innerWidth', 360)
    })

    it('splits all 20 commands by purpose and names their scope', () => {
      render(
        <ThemeProvider>
          <TopBar {...photo} />
        </ThemeProvider>
      )
      fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
        'Actions',
        'Photo info',
        'Share',
        'Project',
      ])
      expect(labels()).toEqual([
        'Auto',
        'Copy edits',
        'Turn left',
        'Turn right',
        'Turn upright',
        'Remove from project',
        'Move to trash',
      ])
      fireEvent.click(screen.getByRole('tab', { name: 'Photo info' }))
      expect(labels()).toEqual(['Change capture date…', 'Change place…', 'Title and keywords…'])
      fireEvent.click(screen.getByRole('tab', { name: 'Project' }))
      expect(labels()).toEqual([
        'Add this photo to project…',
        'New project from this photo…',
        'Keep on this phone',
        'Next photo after rating',
        'Settings',
      ])
      fireEvent.click(screen.getByRole('tab', { name: 'Share' }))
      expect(labels()).toEqual([
        'Social media image…',
        'New collage, book or film…',
        'Print 1 photo…',
        'Share gallery of 23 photos…',
        'Slideshow of 23 photos',
      ])
      fireEvent.click(screen.getByRole('menuitem', { name: 'Print 1 photo…' }))
      expect(photo.onPrint).toHaveBeenCalledOnce()
      expect(screen.queryByRole('menu')).toBeNull()
    })

    it('keeps optional commands reachable with keys and returns focus on Escape', () => {
      vi.stubGlobal('innerWidth', 844)
      vi.stubGlobal('innerHeight', 390)
      render(
        <ThemeProvider>
          <TopBar
            {...photo}
            onUndo={vi.fn()}
            onPasteEdits={vi.fn()}
            onPasteChosen={vi.fn()}
            onDevelopFilm={vi.fn()}
            onChangeFilmData={vi.fn()}
            onToggleAnalogTools={vi.fn()}
            onToggleSource={vi.fn()}
            onChangeKind={vi.fn()}
            keepOnPhone={{ ...photo.keepOnPhone, onSmall: vi.fn() }}
            onPhonePhotos={vi.fn()}
            stack={{ open: true, onToggle: vi.fn(), onPutOnTop: vi.fn(), onUnstack: vi.fn() }}
          />
        </ThemeProvider>
      )
      const more = screen.getByRole('button', { name: 'More actions' })
      fireEvent.click(more)
      expect(labels()).toHaveLength(11)
      expect(labels()).toContain('Paste some edits…')
      expect(screen.getByRole('menuitem', { name: 'Undo last edit' })).toHaveFocus()
      press('Tab', true)
      press('ArrowRight')
      expect(screen.getByRole('tab', { name: 'Photo info', selected: true })).toHaveFocus()
      expect(labels()).toContain('Film data…')
      expect(labels()).toContain('Kind of photo…')
      press('End')
      expect(labels()).toHaveLength(11)
      expect(labels()).toContain('Photos of this phone')
      press('Tab')
      expect(screen.getByRole('menuitem', { name: 'Close stack' })).toHaveFocus()
      press('ArrowDown')
      expect(screen.getByRole('menuitem', { name: 'Put on top of the stack' })).toHaveFocus()
      press('Escape')
      expect(more).toHaveFocus()
      fireEvent.click(more)
      expect(screen.getByRole('tab', { name: 'Actions', selected: true })).toBeVisible()
      press('Tab', true)
      press('Escape')
      expect(more).toHaveFocus()
    })

    it('omits empty tabs and keeps German names when no total is known', () => {
      setTexts(german.texts)
      try {
        render(
          <ThemeProvider>
            <TopBar
              {...baseProps}
              selectedCount={1}
              layout="mobile"
              view="detail"
              photoPosition="1 von 3"
              onChangeDate={vi.fn()}
              onShareGallery={vi.fn()}
            />
          </ThemeProvider>
        )
        fireEvent.click(screen.getByRole('button', { name: 'Weitere Aktionen' }))
        expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
          'Fotoinfos',
          'Teilen',
          'Projekt',
        ])
        fireEvent.click(screen.getByRole('tab', { name: 'Teilen' }))
        expect(labels()).toEqual(['Galerie teilen…'])
      } finally {
        setTexts({})
      }
    })
  })

  it('shows only what belongs to the open photo on a phone', () => {
    render(
      <ThemeProvider>
        <TopBar
          {...baseProps}
          view="detail"
          layout="mobile"
          photoPosition="1 of 3"
          onRemove={vi.fn()}
          onLogout={vi.fn()}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(screen.getByRole('menuitem', { name: 'Move to trash' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Project' }))
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'User guide' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Log out' })).toBeNull()
    expect(screen.queryByRole('menuitemcheckbox', { name: 'Stack RAW and JPEG pairs' })).toBeNull()
  })

  it('has a menu for sharing on a desktop, and leaves the photos to the bar below', () => {
    const onPrint = vi.fn()
    render(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" onPrint={onPrint} onTurn={vi.fn()} />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(screen.queryByRole('menuitem', { name: /Turn|Print/ })).toBeNull()
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'Share and print' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Print 3 photos…' }))
    expect(onPrint).toHaveBeenCalledOnce()
  })

  it('keeps its controls in place when several photos are selected (LAY-17)', () => {
    const names = (selectedCount: number) => {
      const view = render(
        <ThemeProvider>
          <TopBar {...baseProps} view="grid" selectedCount={selectedCount} />
        </ThemeProvider>
      )
      const buttons = screen.getAllByRole('button').map((one) => one.textContent)
      view.unmount()
      return buttons.map((name) => name?.replace(/\d+$/, ''))
    }
    expect(names(2)).toEqual(names(1))
  })

  it('shows progress before Import when the AI status arrives on a phone (LAY-17)', () => {
    const header = (waiting: number) => (
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" layout="mobile" />
        <AnalysisStatus waiting={waiting} />
      </ThemeProvider>
    )
    const { rerender } = render(header(0))
    const importButton = screen.getByRole('button', { name: 'Import photos into this project' })
    const after = importButton.nextElementSibling
    rerender(header(40))
    const progress = screen.getByRole('button', { name: /The AI looks at/ })
    expect(progress.compareDocumentPosition(importButton)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(importButton.nextElementSibling).toBe(after)
  })

  it('keeps the name of the project readable with large letters on a phone', () => {
    render(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" layout="mobile" />
      </ThemeProvider>
    )
    const name = screen.getByRole('button', { name: baseProps.projectName })
    expect(name).toHaveClass('phone-title')
    expect(name.closest('.phone-bar')).toHaveClass('flex-wrap')
    expect(screen.getByText(baseProps.projectName)).toHaveClass('line-clamp-2', 'whitespace-normal')
    fireEvent.click(name)
    expect(screen.getByRole('textbox', { name: 'Project name' })).toHaveValue(baseProps.projectName)
  })

  it.each([
    [1, 'Share gallery of 1 photo…'],
    [undefined, 'Share gallery…'],
  ] as const)('marks the gallery dialog with %s photos shown (MENU-3)', (shownCount, name) => {
    const onShareGallery = vi.fn()
    render(
      <ThemeProvider>
        <TopBar
          {...baseProps}
          view="grid"
          selectedCount={1}
          shownCount={shownCount}
          onShareGallery={onShareGallery}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Share and print' }))
    fireEvent.click(screen.getByRole('menuitem', { name }))
    expect(onShareGallery).toHaveBeenCalledOnce()
  })

  it('says how many photos it takes, also while only one of them is selected', () => {
    const props = { onSlideshow: vi.fn(), onPrint: vi.fn(), onShareGallery: vi.fn() }
    render(
      <ThemeProvider>
        <TopBar {...baseProps} {...props} view="grid" selectedCount={1} shownCount={23} />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Share and print' }))
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Print 1 photo…',
      'Share gallery of 23 photos…',
    ])
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(screen.getByRole('menuitem', { name: 'Slideshow of 23 photos' })).toBeInTheDocument()
  })

  it.each([
    [1440, true],
    [1100, false],
  ])('has the settings in the header where there is room (%s px)', (width, inHeader) => {
    vi.stubGlobal('innerWidth', width)
    const onOpenSettings = vi.fn()
    render(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" onOpenSettings={onOpenSettings} />
      </ThemeProvider>
    )
    if (!inHeader) fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole(inHeader ? 'button' : 'menuitem', { name: 'Settings' }))
    expect(onOpenSettings).toHaveBeenCalledOnce()
    vi.unstubAllGlobals()
  })

  it('resets the filters from the header where there is no row for them', () => {
    const onResetFilters = vi.fn()
    const bar = (resetInHeader: boolean, filterCount = 2) => (
      <ThemeProvider>
        <TopBar
          {...baseProps}
          view="grid"
          layout="mobile"
          filterCount={filterCount}
          onResetFilters={onResetFilters}
          resetInHeader={resetInHeader}
        />
        <PhoneFilters
          triggerRef={baseProps.filterButtonRef}
          controls={baseProps.filters}
          count={filterCount}
          onReset={onResetFilters}
        />
      </ThemeProvider>
    )
    const { rerender } = render(bar(false))
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
    rerender(bar(true))
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(onResetFilters).toHaveBeenCalledOnce()
    rerender(bar(true, 0))
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Filters' })).toHaveFocus()
    expect(screen.queryByText('0')).toBeNull()
  })

  it('leaves out what needs a photo while none is selected', () => {
    render(
      <ThemeProvider>
        <TopBar
          {...baseProps}
          selectedCount={0}
          view="grid"
          layout="mobile"
          onQuickFix={vi.fn()}
          onOpenSocialExport={vi.fn()}
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    const names = Array.from(screen.getByRole('menu').querySelectorAll('button')).map(
      (item) => item.textContent
    )
    expect(names).toEqual([
      'Stack RAW and JPEG pairs',
      'Next photo after rating',
      'Settings',
      'User guide',
    ])
  })

  it('starts one automatic correction', () => {
    const onQuickFix = vi.fn()
    render(
      <ThemeProvider>
        <TopBar {...baseProps} view="detail" onQuickFix={onQuickFix} />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Auto corrections' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'White balance' }))
    expect(onQuickFix).toHaveBeenCalledWith('auto_white_balance')
  })

  it('keeps "Auto" in its place while somebody crops', () => {
    vi.stubGlobal('innerWidth', 1440)
    const bar = (waiting: boolean) => (
      <ThemeProvider>
        <TopBar
          {...baseProps}
          view="detail"
          selectedCount={2}
          onQuickFix={vi.fn()}
          waiting={waiting}
        />
      </ThemeProvider>
    )
    const { rerender } = render(bar(false))
    const names = () => screen.getAllByRole('button').map((button) => button.textContent)
    const before = names()
    expect(screen.getByRole('button', { name: 'Auto corrections' })).toBeEnabled()
    rerender(bar(true))
    expect(names()).toEqual(before)
    expect(screen.getByRole('button', { name: 'Auto corrections' })).toBeDisabled()
    fireEvent.keyDown(document.body, { key: '/' })
    expect(screen.queryByRole('dialog')).toBeNull()
    vi.unstubAllGlobals()
  })

  it('offers undo in the mobile menu once there is something to undo', () => {
    const onUndo = vi.fn()
    const bar = (undo?: () => void) => (
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" layout="mobile" onUndo={undo} />
      </ThemeProvider>
    )
    const { rerender } = render(bar())
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(screen.queryByRole('menuitem', { name: 'Undo last edit' })).not.toBeInTheDocument()
    rerender(bar(onUndo))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Undo last edit' }))
    expect(onUndo).toHaveBeenCalledOnce()
  })
})

it('shows the tools for film only to those who want them', () => {
  mockMatchMedia()
  const onToggleAnalogTools = vi.fn()
  const onDevelopFilm = vi.fn()
  const bar = (layout: 'desktop' | 'mobile', analogTools: boolean) => (
    <ThemeProvider>
      <TopBar
        {...baseProps}
        view="grid"
        layout={layout}
        selectedCount={2}
        onQuickFix={vi.fn()}
        analogTools={analogTools}
        onToggleAnalogTools={onToggleAnalogTools}
        onDevelopFilm={analogTools ? onDevelopFilm : undefined}
      />
    </ThemeProvider>
  )
  const { rerender } = render(bar('desktop', false))
  fireEvent.click(screen.getByRole('button', { name: 'Auto corrections' }))
  expect(screen.queryByRole('menuitem', { name: 'Develop film scans' })).toBeNull()
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  const choice = screen.getByRole('menuitemcheckbox', { name: 'Analog photography' })
  expect(choice).toHaveAttribute('aria-checked', 'false')
  fireEvent.click(choice)
  expect(onToggleAnalogTools).toHaveBeenCalledTimes(1)

  rerender(bar('desktop', true))
  fireEvent.click(screen.getByRole('button', { name: 'Auto corrections' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Develop film scans' }))
  expect(onDevelopFilm).toHaveBeenCalledTimes(1)

  // Phones have both in one menu.
  rerender(bar('mobile', true))
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  expect(screen.getByRole('menuitemcheckbox', { name: 'Analog photography' })).toHaveAttribute(
    'aria-checked',
    'true'
  )
  fireEvent.click(screen.getByRole('menuitem', { name: 'Develop film scans' }))
  expect(onDevelopFilm).toHaveBeenCalledTimes(2)
})

it.each(['desktop', 'mobile'] as const)(
  'opens the project galleries and offers the current feedback version, %s',
  (layout) => {
    mockMatchMedia()
    const openGallery = vi.fn()
    const change = vi.fn()
    const filters = createFilterControls()
    filters.finder = {
      search: '',
      meaning: { available: false },
    } as WorkspaceFilterControls['finder']
    filters.clients = {
      filter: { gallery: 'studio', mine: 5, stars: 1 },
      legacy: false,
      openGallery,
      change,
      retry: vi.fn(),
      galleries: [
        {
          id: 'studio',
          title: 'Studio',
          selection_new: true,
          on_host: false,
          feedback_revision: 17,
          feedback_checked_at: null,
          visitors: [{ id: 51, name: 'Lea', earlier: false }],
        },
      ],
    }
    if (layout === 'desktop')
      filters.clients.galleries.push({
        ...filters.clients.galleries[0],
        id: 'second',
        title: 'Second',
        selection_new: false,
      })
    render(
      <ThemeProvider>
        <TopBar {...baseProps} filters={filters} view="grid" layout={layout} />
        {layout === 'mobile' ? (
          <PhoneFilters
            triggerRef={baseProps.filterButtonRef}
            controls={filters}
            count={0}
            onReset={baseProps.onResetFilters}
          />
        ) : null}
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'New feedback in 1 gallery' }))
    if (layout === 'desktop') fireEvent.click(screen.getByText('Studio'))
    expect(openGallery).toHaveBeenCalledWith('studio')
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }))
    expect(screen.getByText('Feedback version 17')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'My rating' })).toHaveValue('5')
    expect(screen.getByRole('combobox', { name: 'Client rating' })).toHaveValue('1')
    fireEvent.change(screen.getByRole('combobox', { name: 'Person' }), { target: { value: '51' } })
    expect(change).toHaveBeenCalledWith({ ...filters.clients.filter, visitor: 51 })
  }
)
