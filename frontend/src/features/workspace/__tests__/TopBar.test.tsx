import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render as renderPlain, screen } from '@testing-library/react'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import { AI_KEY } from '../../ai/useAi'
import { TopBar } from '../components/TopBar'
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
  finder: {} as WorkspaceFilterControls['finder'],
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
  onResetFilters: vi.fn(),
  stackPairsEnabled: false,
  onToggleStackPairs: vi.fn(),
  stackTogglePending: false,
  selectedCount: 3,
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
  })

  it.each([
    [1440, 'Assistant', 'Export3'],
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

  it('keeps the name of the project rather than words', () => {
    vi.stubGlobal('innerWidth', 1024)
    render(bar)
    expect(screen.getByText('Export')).toHaveClass('sr-only')
  })

  it('offers the size control only in the grid', () => {
    const { rerender } = render(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" />
      </ThemeProvider>
    )
    expect(screen.getByLabelText('Thumbnail size')).toBeInTheDocument()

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
    expect(screen.getByRole('menuitem', { name: 'Settings' })).toBeInTheDocument()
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

  it('keeps the name of the project readable with large letters on a phone', () => {
    render(
      <ThemeProvider>
        <TopBar {...baseProps} view="grid" layout="mobile" />
      </ThemeProvider>
    )
    const name = screen.getByRole('button', { name: baseProps.projectName })
    expect(name).toHaveClass('phone-title')
    expect(name.closest('.phone-bar')).not.toBeNull()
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
      'Share gallery of 23 photos',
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
    const bar = (resetInHeader: boolean) => (
      <ThemeProvider>
        <TopBar
          {...baseProps}
          view="grid"
          layout="mobile"
          filterCount={2}
          onResetFilters={onResetFilters}
          resetInHeader={resetInHeader}
        />
      </ThemeProvider>
    )
    const { rerender } = render(bar(false))
    expect(screen.queryByRole('button', { name: 'Clear all' })).toBeNull()
    rerender(bar(true))
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(onResetFilters).toHaveBeenCalledOnce()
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
    fireEvent.click(screen.getByRole('button', { name: 'Automatic corrections' }))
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
    expect(screen.getByRole('button', { name: 'Automatic corrections' })).toBeEnabled()
    rerender(bar(true))
    expect(names()).toEqual(before)
    expect(screen.getByRole('button', { name: 'Automatic corrections' })).toBeDisabled()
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
  fireEvent.click(screen.getByRole('button', { name: 'Automatic corrections' }))
  expect(screen.queryByRole('menuitem', { name: 'Develop film scans' })).toBeNull()
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
  const choice = screen.getByRole('menuitemcheckbox', { name: 'Analog photography' })
  expect(choice).toHaveAttribute('aria-checked', 'false')
  fireEvent.click(choice)
  expect(onToggleAnalogTools).toHaveBeenCalledTimes(1)

  rerender(bar('desktop', true))
  fireEvent.click(screen.getByRole('button', { name: 'Automatic corrections' }))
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
