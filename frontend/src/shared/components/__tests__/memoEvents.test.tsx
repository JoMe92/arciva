import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { memoEvents } from '../memoEvents'

type Props = {
  name: string
  onPress?: () => void
  actions: { count: number; stack: { open: boolean; onStack?: () => void } }
}

const draw = vi.fn()
const Bar = memoEvents(function Bar({ name, onPress, actions }: Props) {
  draw()
  return (
    <>
      <p>{`${name} ${actions.count} ${actions.stack.open}`}</p>
      {onPress ? <button onClick={onPress}>Press</button> : null}
      {actions.stack.onStack ? <button onClick={actions.stack.onStack}>Stack</button> : null}
    </>
  )
})

const bar = (events: { press?: () => void; stack?: () => void }, count = 1, open = false) => (
  <Bar
    name="Bar"
    onPress={events.press && (() => events.press?.())}
    actions={{ count, stack: { open, onStack: events.stack && (() => events.stack?.()) } }}
  />
)

describe('memoEvents', () => {
  beforeEach(() => draw.mockClear())

  it('is not drawn for new events, and calls the newest', () => {
    const [old, press, stack] = [vi.fn(), vi.fn(), vi.fn()]
    const { rerender } = render(bar({ press: old, stack: old }))
    rerender(bar({ press, stack }))
    expect(draw).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByText('Press'))
    fireEvent.click(screen.getByText('Stack'))
    expect(old).not.toHaveBeenCalled()
    expect(press).toHaveBeenCalledTimes(1)
    expect(stack).toHaveBeenCalledTimes(1)
  })

  it('is drawn when a value changes, or whether there is an event', () => {
    const press = vi.fn()
    const { rerender } = render(bar({ press }))
    rerender(bar({ press }, 2))
    expect(screen.getByText('Bar 2 false')).toBeInTheDocument()
    rerender(bar({ press }, 2, true))
    expect(screen.getByText('Bar 2 true')).toBeInTheDocument()
    rerender(bar({}, 2, true))
    expect(screen.queryByText('Press')).toBeNull()
    rerender(bar({ press, stack: press }, 2, true))
    fireEvent.click(screen.getByText('Stack'))
    expect(press).toHaveBeenCalledTimes(1)
    expect(draw).toHaveBeenCalledTimes(5)
  })
})
