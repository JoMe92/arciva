import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { SelectedAtBottom, SelectedAtTop } from '../SelectedPhotos'
import { useCompactLayout } from '../../shared/hooks/useCompactLayout'

vi.mock('../../shared/hooks/useCompactLayout', () => ({ useCompactLayout: vi.fn() }))
const screenIs = (compact: boolean, short = false) =>
  vi
    .mocked(useCompactLayout)
    .mockReturnValue({ compact, short } as ReturnType<typeof useCompactLayout>)

const onSelect = vi.fn()
const onClear = vi.fn()
const show = (count: number) => {
  const picked = {
    count,
    disabled: false,
    onClear,
    actions: [{ key: 'trash', label: 'Move to trash', icon: null, onSelect, danger: true }],
  }
  return render(
    <>
      <SelectedAtTop {...picked}>
        <h1>Similar photos</h1>
      </SelectedAtTop>
      <SelectedAtBottom {...picked} />
    </>
  )
}

beforeEach(() => vi.clearAllMocks())

it.each([
  ['a desktop', false],
  ['a phone', true],
])('says once how many are selected, beside what is done with them, on %s', (_, compact) => {
  screenIs(compact)
  show(1234)
  expect(screen.getByText('1,234 selected')).toHaveAttribute('aria-live', 'polite')
  fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
  expect(onSelect).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
  expect(onClear).toHaveBeenCalledOnce()
  // The bar at the bottom takes the place of the navigation.
  expect(screen.queryAllByRole('group', { name: 'Selected photos' })).toHaveLength(compact ? 1 : 0)
})

it('does not fill what moves photos to the trash', () => {
  screenIs(false)
  show(2)
  expect(screen.getByRole('button', { name: 'Move to trash' })).toHaveClass('btn--danger-plain')
})

it('leaves only the title while nothing is selected', () => {
  screenIs(true)
  show(0)
  expect(screen.getByRole('heading', { name: 'Similar photos' })).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})
