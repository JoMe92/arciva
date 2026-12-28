import { fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { useToolFocus } from '../toolFocus'

function Mark({ name }: { name: string }) {
  const ref = useRef<HTMLButtonElement>(null)
  useToolFocus(ref, 'radial')
  return <button ref={ref}>{name}</button>
}

const Page = ({ mark, panel = true }: { mark?: string; panel?: boolean }) => (
  <>
    <button>New layer</button>
    {panel ? <button data-mask-tool="radial">Circle</button> : null}
    {mark ? <Mark key={mark} name={mark} /> : null}
  </>
)
const button = (name: string) => screen.getByRole('button', { name })

describe('focus of a tool on the photo', () => {
  it('goes to the photo, to the handle, and back to the tool', () => {
    const { rerender } = render(<Page />)
    button('New layer').focus()
    fireEvent.keyDown(button('New layer'), { key: 'Enter' })
    rerender(<Page mark="Photo" />)
    expect(button('Photo')).toHaveFocus()
    fireEvent.keyDown(button('Photo'), { key: 'Enter' })
    rerender(<Page mark="Handle" />)
    expect(button('Handle')).toHaveFocus()
    fireEvent.keyDown(button('Handle'), { key: 'Escape' })
    rerender(<Page />)
    expect(button('Circle')).toHaveFocus()
  })

  it('goes back to where it came from if the tool is gone as well', () => {
    const { rerender } = render(<Page panel={false} />)
    button('New layer').focus()
    fireEvent.keyDown(button('New layer'), { key: 'Enter' })
    rerender(<Page panel={false} mark="Photo" />)
    fireEvent.keyDown(button('Photo'), { key: 'Escape' })
    rerender(<Page panel={false} />)
    expect(button('New layer')).toHaveFocus()
  })

  it('stays where it is after a click', () => {
    const { rerender } = render(<Page />)
    button('Circle').focus()
    fireEvent.keyDown(button('Circle'), { key: 'Enter' })
    fireEvent.pointerDown(button('Circle'))
    rerender(<Page mark="Handle" />)
    expect(button('Circle')).toHaveFocus()
  })
})
