import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createShared, useShared, type Shared } from '../useShared'

type Both = { a: number; b: number }

describe('useShared', () => {
  it('draws only who reads what has changed', () => {
    const shared = createShared<Both>({ a: 1, b: 1 })
    const draw = vi.fn()
    const Reads = ({ from, name }: { from: Shared<Both>; name: 'a' | 'b' }) => {
      draw(name)
      return <p data-testid={name}>{useShared(from, (value) => value[name])}</p>
    }
    const Around = () => {
      draw('around')
      return (
        <>
          <Reads from={shared} name="a" />
          <Reads from={shared} name="b" />
        </>
      )
    }
    render(<Around />)
    draw.mockClear()
    act(() => shared.set({ a: 2, b: 1 }))
    expect(screen.getByTestId('a')).toHaveTextContent('2')
    expect(draw.mock.calls).toEqual([['a']])
  })

  it('tells nobody who has left, nor about the same value', () => {
    const shared = createShared(1)
    const listener = vi.fn()
    const leave = shared.listen(listener)
    shared.set(1)
    expect(listener).not.toHaveBeenCalled()
    shared.set(2)
    leave()
    shared.set(3)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
