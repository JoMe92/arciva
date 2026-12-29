import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { ZoomControls } from '../components/ZoomControls'
import { DetailView } from '../components/Views'
import type { Photo } from '../types'

it('zooms a project photo by the same step with the buttons and keys', () => {
  const photo = { id: 'a', name: 'a.jpg', type: 'JPEG', previewSrc: '/a.jpg' } as Photo
  const onZoomChange = vi.fn()
  render(
    <DetailView
      items={[photo]}
      index={0}
      setIndex={vi.fn()}
      showFilmstrip={false}
      onZoomChange={onZoomChange}
    />
  )
  const controls = screen.getByRole('group', { name: 'Zoom' })
  expect(controls.closest('.absolute')).toHaveClass('bottom-3', 'right-3')
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
  expect(onZoomChange).toHaveBeenLastCalledWith(1.2)
  fireEvent.keyDown(window, { key: '+' })
  expect(onZoomChange).toHaveBeenLastCalledWith(1.44)
})

const props = {
  minZoom: 1,
  maxZoom: 4,
  ratio: 1.5,
  children: null,
}

it('says how large the pixels are, and changes between the whole photo and 100 %', () => {
  const onZoom = vi.fn()
  const whole = { x: 0, y: 0, width: 1, height: 1 }
  const real = { ...props, realZoom: 4, closeZoom: 4, visible: whole, onZoom, onMove: vi.fn() }
  const { rerender } = render(<ZoomControls {...real} zoom={1} />)
  const button = screen.getByRole('button', { name: '25%, Show at 100%' })
  expect(button).toHaveTextContent('25%')
  fireEvent.click(button)
  expect(onZoom).toHaveBeenLastCalledWith(4)
  rerender(<ZoomControls {...real} zoom={4} />)
  expect(screen.getByRole('button', { name: '100%, Fit the photo' })).toHaveTextContent('100%')
})

it('shows the overview only while zoomed in', () => {
  const onZoom = vi.fn()
  const whole = { x: 0, y: 0, width: 1, height: 1 }
  const { rerender } = render(
    <ZoomControls {...props} zoom={1} visible={whole} onZoom={onZoom} onMove={vi.fn()} />
  )
  expect(screen.queryByTestId('zoom-overview')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Zoom out' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
  expect(onZoom).toHaveBeenLastCalledWith(1.2)

  const onMove = vi.fn()
  const part = { x: 0.25, y: 0.25, width: 0.5, height: 0.5 }
  rerender(<ZoomControls {...props} zoom={2} visible={part} onZoom={onZoom} onMove={onMove} />)
  const overview = screen.getByTestId('zoom-overview')
  overview.getBoundingClientRect = () => ({ left: 10, top: 20, width: 200, height: 100 }) as DOMRect
  fireEvent.pointerDown(overview, { clientX: 60, clientY: 95 })
  expect(onMove).toHaveBeenCalledWith(0.25, 0.75)
  fireEvent.click(screen.getByRole('button', { name: '2.0×, Fit the photo' }))
  expect(onZoom).toHaveBeenLastCalledWith(1)
})
