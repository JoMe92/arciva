import { fireEvent, render, screen } from '@testing-library/react'
import { vi } from 'vitest'
import { InspectorPanel } from '../components/InspectorPanel'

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
  metadataWarnings: [],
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
