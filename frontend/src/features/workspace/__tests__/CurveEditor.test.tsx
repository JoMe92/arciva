import { useEffect, useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { CurveEditor } from '../components/CurveEditor'
import type { CurvePoint } from '../quickFixState'

const STRAIGHT: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
]

function show(initial = STRAIGHT) {
  const latest = { current: initial }
  const onPointerDown = vi.fn()
  function Host() {
    const [points, setPoints] = useState(initial)
    useEffect(() => {
      latest.current = points
    }, [points])
    return (
      <CurveEditor
        points={points}
        onChange={setPoints}
        color="black"
        sliderEvents={{ onPointerDown }}
      />
    )
  }
  render(<Host />)
  const curve = screen.getByRole('group', { name: 'Curve' })
  curve.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 200 }) as DOMRect
  const at = (type: 'pointerdown' | 'pointermove' | 'pointerup', x: number, y: number) =>
    // jsdom has no pointer events with a place.
    fireEvent(curve, new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }))
  return { latest, at, onPointerDown }
}

it('adds a point only on the line, and does not bend it before it is moved', () => {
  const { latest, at, onPointerDown } = show()
  at('pointerdown', 40, 40)
  expect(latest.current).toEqual(STRAIGHT)
  expect(onPointerDown).not.toHaveBeenCalled()

  // Four pixels beside the line.
  at('pointerdown', 100, 96)
  expect(latest.current).toHaveLength(3)
  expect(latest.current[1].x).toBeCloseTo(0.5)
  expect(latest.current[1].y).toBeCloseTo(0.5)
  at('pointermove', 100, 76)
  at('pointerup', 100, 76)
  expect(latest.current[1].y).toBeCloseTo(0.6)
  // The drag is one step to undo, as with a slider.
  expect(onPointerDown).toHaveBeenCalledTimes(1)
  at('pointermove', 100, 10)
  expect(latest.current[1].y).toBeCloseTo(0.6)
})

it('shows the values of the chosen point, takes numbers, and deletes it', () => {
  const { latest } = show([STRAIGHT[0], { x: 0.5, y: 0.6 }, STRAIGHT[1]])
  fireEvent.focus(screen.getByRole('button', { name: 'Point 2: 128 becomes 153' }))
  fireEvent.click(screen.getByRole('button', { name: 'Output 153, enter a number' }))
  const field = screen.getByRole('textbox', { name: 'Output value' })
  fireEvent.change(field, { target: { value: '204' } })
  fireEvent.keyDown(field, { key: 'Enter' })
  expect(latest.current[1].y).toBeCloseTo(0.8)
  fireEvent.click(screen.getByRole('button', { name: 'Delete point' }))
  expect(latest.current).toEqual(STRAIGHT)
})

it('lets a finger scroll beside the line, without losing the chosen point', () => {
  const { at } = show([STRAIGHT[0], { x: 0.5, y: 0.6 }, STRAIGHT[1]])
  fireEvent.focus(screen.getByRole('button', { name: /^Point 2/ }))
  const beside = new MouseEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 180 })
  Object.defineProperty(beside, 'pointerType', { value: 'touch' })
  const curve = screen.getByRole('group', { name: 'Curve' })
  fireEvent(curve, beside)
  expect(screen.getByRole('button', { name: 'Delete point' })).toBeInTheDocument()
  // `fireEvent` returns false if the browser may not scroll.
  expect(fireEvent.touchMove(curve)).toBe(true)
  at('pointerdown', 100, 80)
  expect(fireEvent.touchMove(curve)).toBe(false)
  at('pointerup', 100, 80)
  expect(fireEvent.touchMove(curve)).toBe(true)
})

it('keeps the keys of a point away from the photos', () => {
  const onKeyDown = vi.fn()
  window.addEventListener('keydown', onKeyDown)
  const { latest } = show([STRAIGHT[0], { x: 0.5, y: 0.6 }, STRAIGHT[1]])
  const point = screen.getByRole('button', { name: /^Point 2/ })
  fireEvent.keyDown(point, { key: 'ArrowUp', shiftKey: true })
  expect(latest.current[1].y).toBeCloseTo(0.6 + 10 / 255)
  fireEvent.keyDown(point, { key: 'Delete' })
  expect(latest.current).toHaveLength(2)
  // The ends of the curve stay.
  fireEvent.keyDown(screen.getByRole('button', { name: /^Point 1/ }), { key: 'Delete' })
  expect(latest.current).toHaveLength(2)
  expect(onKeyDown).not.toHaveBeenCalled()
  window.removeEventListener('keydown', onKeyDown)
})
