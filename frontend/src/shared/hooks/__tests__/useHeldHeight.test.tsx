import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useHeldHeight } from '../useHeldHeight'

function Area({
  waiting,
  height,
  keepLargest,
}: {
  waiting: boolean
  height: number
  keepLargest?: boolean
}) {
  const ref = useHeldHeight<HTMLDivElement>(waiting, keepLargest)
  return <div ref={ref} data-testid="area" data-height={height} />
}

it('stays as high as it was until the next content is there (D196)', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return Number(this.dataset.height)
  })
  const { rerender } = render(<Area waiting={false} height={240} />)
  const area = screen.getByTestId('area')
  rerender(<Area waiting height={90} />)
  expect(area.style.minHeight).toBe('240px')
  rerender(<Area waiting={false} height={300} />)
  expect(area.style.minHeight).toBe('')
  rerender(<Area waiting height={90} />)
  expect(area.style.minHeight).toBe('300px')
  vi.restoreAllMocks()
})

it('stays as high as the highest content so far, if that is asked for (D196)', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement
  ) {
    return Math.max(Number(this.dataset.height), parseInt(this.style.minHeight) || 0)
  })
  const { rerender } = render(<Area keepLargest waiting={false} height={240} />)
  const area = screen.getByTestId('area')
  for (const height of [90, 300, 240]) {
    rerender(<Area keepLargest waiting height={90} />)
    rerender(<Area keepLargest waiting={false} height={height} />)
  }
  expect(area.style.minHeight).toBe('300px')
  vi.restoreAllMocks()
})
