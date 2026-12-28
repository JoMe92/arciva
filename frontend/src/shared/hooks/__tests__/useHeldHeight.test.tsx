import { render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useHeldHeight } from '../useHeldHeight'

function Area({ waiting, height }: { waiting: boolean; height: number }) {
  const ref = useHeldHeight<HTMLDivElement>(waiting)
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
