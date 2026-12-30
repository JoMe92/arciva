import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { InspectorPanel } from '../components/InspectorPanel'
import { MobileNav } from '../components/MobileComponents'

const props = {
  collapsed: false,
  onCollapse: vi.fn(),
  onExpand: vi.fn(),
  hasSelection: true,
  selectionCount: 1,
  otherProjects: [],
  onUseAdjustments: vi.fn(),
  facts: [{ label: 'Camera', value: 'X-T5' }],
  metadataSummary: null,
  metadataRows: [],
  metadataLoading: false,
  metadataError: null,
  mode: 'mobile' as const,
}

it('lists other projects only if there are any', () => {
  const { rerender } = render(<InspectorPanel {...props} />)
  expect(screen.getByText('X-T5')).toBeInTheDocument()
  expect(screen.queryByText('Also in')).not.toBeInTheDocument()

  const wedding = { id: 'p2', name: 'Wedding' }
  rerender(<InspectorPanel {...props} otherProjects={[wedding]} />)
  fireEvent.click(screen.getByRole('button', { name: 'Use adjustments of Wedding' }))
  expect(props.onUseAdjustments).toHaveBeenCalledWith(wedding)
})

it('shows what can be seen on the photo', () => {
  render(<InspectorPanel {...props} description="A bridge in the morning." />)
  expect(screen.getByText('A bridge in the morning.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
})

it('shortens long descriptions so that the data stays in sight', () => {
  render(<InspectorPanel {...props} description={'A bridge. '.repeat(30)} />)
  fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
  expect(screen.getByRole('button', { name: 'Show less' })).toBeInTheDocument()
})

it.each([false, true])('keeps Info before Edit in the phone navigation (rail: %s)', (rail) => {
  const onSelectPanel = vi.fn()
  render(
    <MobileNav
      rail={rail}
      activePanel="details"
      onSelectPanel={onSelectPanel}
      onOpenExport={vi.fn()}
      canExport
      hasPhoto
    />
  )
  const [, info, edit] = screen.getAllByRole('button')
  expect(info).toHaveAccessibleName('Info')
  expect(info).toHaveAttribute('aria-current', 'page')
  expect(edit).toHaveAccessibleName('Edit')
  fireEvent.click(edit)
  expect(onSelectPanel).toHaveBeenCalledWith('edit')
})

it('reaches its tabs with the arrow keys', () => {
  render(<InspectorPanel {...props} mode="sidebar" />)
  const [info, edit] = screen.getAllByRole('tab')
  expect(info).toHaveAccessibleName('Info')
  expect(edit).toHaveAccessibleName('Edit')
  const onPageKey = vi.fn()
  window.addEventListener('keydown', onPageKey)
  info.focus()
  fireEvent.keyDown(info, { key: 'ArrowRight' })
  expect(edit).toHaveFocus()
  expect(edit).toHaveAttribute('aria-selected', 'true')
  fireEvent.keyDown(edit, { key: 'ArrowRight' })
  expect(info).toHaveFocus()
  // The page would open the next photo.
  expect(onPageKey).not.toHaveBeenCalled()
  window.removeEventListener('keydown', onPageKey)
})

it('leads to the film data only if it is asked for', () => {
  const onChangeFilmData = vi.fn()
  const { rerender } = render(<InspectorPanel {...props} />)
  expect(screen.queryByRole('button', { name: /film data/i })).toBeNull()
  rerender(<InspectorPanel {...props} onChangeFilmData={onChangeFilmData} />)
  fireEvent.click(screen.getByRole('button', { name: 'Change film data…' }))
  expect(onChangeFilmData).toHaveBeenCalled()
  rerender(<InspectorPanel {...props} selectionCount={3} onChangeFilmData={onChangeFilmData} />)
  expect(screen.getByRole('button', { name: 'Film data of 3 photos…' })).toBeInTheDocument()
})

it('leaves the arrow keys to the photos after a click on a tab', () => {
  render(<InspectorPanel {...props} mode="sidebar" />)
  const [info, edit] = screen.getAllByRole('tab')
  edit.focus()
  fireEvent.mouseUp(edit)
  fireEvent.click(edit)
  expect(edit).toHaveAttribute('aria-selected', 'true')
  expect(document.body).toHaveFocus()
  expect(info).not.toHaveFocus()
})

it('cannot be reached with the Tab key while it is closed', () => {
  const { container, rerender } = render(<InspectorPanel {...props} mode="sidebar" />)
  const body = container.querySelector('[data-panel="body"]')
  expect(body).not.toHaveAttribute('inert')
  rerender(<InspectorPanel {...props} mode="sidebar" collapsed />)
  expect(body).toHaveAttribute('inert')
})
