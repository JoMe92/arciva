import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { TopBar } from '../components/TopBar'
import { type WorkspaceFilterControls } from '../types'
import { ThemeProvider } from '../../../shared/theme'

const createFilterControls = (): WorkspaceFilterControls => ({
  minStars: 0,
  setMinStars: vi.fn(),
  filterColor: 'Any',
  setFilterColor: vi.fn(),
  showJPEG: true,
  setShowJPEG: vi.fn(),
  showRAW: true,
  setShowRAW: vi.fn(),
  onlyPicked: false,
  setOnlyPicked: vi.fn(),
  hideRejected: false,
  setHideRejected: vi.fn(),
  dateFilterActive: false,
  selectedDayLabel: null,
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
        />
      </ThemeProvider>
    )
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    const names = Array.from(screen.getByRole('menu').querySelectorAll('button')).map(
      (item) => item.textContent
    )
    expect(names).toEqual([
      'Auto enhance',
      'Social media image',
      'Copy edits',
      'Paste edits',
      'Turn right',
      'Turn left',
      'Change capture date',
      'Remove from project',
      'Move to trash',
      'Stack JPEG + RAW',
      'Dark theme',
      'Settings',
      'Log out',
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Social media image' }))
    expect(onOpenSocialExport).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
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
