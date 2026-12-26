import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import SegmentedChoice from '../SegmentedChoice'

const OPTIONS = [
  { value: 'whole', label: 'Whole photo' },
  { value: 'fill', label: 'Fill' },
]

it('is one group of radio buttons, named by the label above it', () => {
  const onChange = vi.fn()
  render(
    <SegmentedChoice
      label="Photo in its place"
      labelled
      name="fill"
      options={OPTIONS}
      value="whole"
      onChange={onChange}
    />
  )
  expect(screen.getByText('Photo in its place')).toHaveClass('field-label')
  expect(screen.getByRole('radiogroup', { name: 'Photo in its place' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Whole photo' })).toBeChecked()
  fireEvent.click(screen.getByRole('radio', { name: 'Fill' }))
  expect(onChange).toHaveBeenCalledWith('fill')
})

it('can be disabled as a whole, or a single choice of it', () => {
  const props = { label: 'Place', name: 'fill', value: 'whole', onChange: () => {} }
  const { rerender } = render(<SegmentedChoice {...props} options={OPTIONS} disabled />)
  expect(screen.getByRole('radiogroup')).toHaveAttribute('aria-disabled', 'true')
  for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled()
  rerender(<SegmentedChoice {...props} options={[OPTIONS[0], { ...OPTIONS[1], disabled: true }]} />)
  expect(screen.getByRole('radio', { name: 'Whole photo' })).toBeEnabled()
  expect(screen.getByRole('radio', { name: 'Fill' })).toBeDisabled()
})
