import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CompareButton, useEditShortcuts } from '../components/CompareButton'
import { createDefaultQuickFixState, hasLook, withFraming, withoutLook } from '../quickFixState'

afterEach(cleanup)

function edited() {
  const state = createDefaultQuickFixState()
  state.exposure.exposure = 0.7
  state.crop.rotation = 3
  return state
}

describe('comparing', () => {
  it('lasts as long as the button is held', () => {
    const onChange = vi.fn()
    render(<CompareButton active={false} onChange={onChange} />)
    const button = screen.getByRole('button', { name: 'Hold to show the original' })
    fireEvent.pointerDown(button)
    expect(onChange).toHaveBeenLastCalledWith(true)
    fireEvent.pointerUp(button)
    expect(onChange).toHaveBeenLastCalledWith(false)
  })

  it('has keys that do not disturb typing', () => {
    const actions = { onCopy: vi.fn(), onPaste: vi.fn(), onCompare: vi.fn() }
    function Page() {
      useEditShortcuts(actions)
      return <input aria-label="Name" />
    }
    render(<Page />)
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'c' })
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true })
    expect(actions.onCopy).not.toHaveBeenCalled()
    fireEvent.keyDown(document.body, { key: 'c' })
    fireEvent.keyDown(document.body, { key: 'v' })
    fireEvent.keyDown(document.body, { key: 'b' })
    fireEvent.keyUp(document.body, { key: 'b' })
    expect(actions.onCopy).toHaveBeenCalledOnce()
    expect(actions.onPaste).toHaveBeenCalledOnce()
    expect(actions.onCompare.mock.calls).toEqual([[true], [false]])
  })
})

describe('transferring a look', () => {
  it('keeps the crop of the target', () => {
    const target = createDefaultQuickFixState()
    target.crop.rotation = -8
    target.color.tint = 0.4
    const next = withFraming(edited(), target)
    expect(next.exposure.exposure).toBe(0.7)
    expect(next.crop.rotation).toBe(-8)
    expect(next.color.tint).toBe(createDefaultQuickFixState().color.tint)
  })

  it('does not count a crop as a look', () => {
    expect(hasLook(edited())).toBe(true)
    expect(hasLook(withoutLook(edited()))).toBe(false)
    expect(withoutLook(edited()).crop.rotation).toBe(3)
  })
})
