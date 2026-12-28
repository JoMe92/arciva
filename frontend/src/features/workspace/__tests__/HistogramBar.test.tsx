import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { HistogramBar } from '../components/PhotoTonesPanel'
import { tellShownPixels } from '../shownPixels'

afterEach(() => tellShownPixels(null))

it('keeps the room for the data of the camera', () => {
  act(() => tellShownPixels({ image: null }))
  const { container } = render(<HistogramBar marked={false} onMark={vi.fn()} />)
  expect(container.querySelector('p')).toHaveClass('histogram-bar__facts')
})

it('shows the tones of the open photo above the tools, and how it was taken', () => {
  const onMark = vi.fn()
  render(<HistogramBar facts="f/2.8 · 1/125 s" marked={false} onMark={onMark} />)
  // There is no photo in the grid.
  expect(screen.queryByRole('group')).toBeNull()

  const image = { data: new Uint8ClampedArray([255, 255, 255, 255]), width: 1, height: 1 }
  act(() => tellShownPixels({ image: image as unknown as ImageData }))
  expect(screen.getByRole('group', { name: 'Brightness of the photo' })).toHaveTextContent(
    'White 100%'
  )
  expect(screen.getByText('f/2.8 · 1/125 s')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Mark in photo' }))
  expect(onMark).toHaveBeenCalled()
})
