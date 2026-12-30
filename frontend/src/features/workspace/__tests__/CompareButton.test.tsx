import { cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CompareButton, SplitButton, useEditShortcuts } from '../components/CompareButton'
import { createDefaultQuickFixState, hasLook, withFraming, withoutLook } from '../quickFixState'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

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

  it('has two round buttons, so that they do not lie over each other', () => {
    const view = render(
      <>
        <SplitButton active={false} onChange={vi.fn()} />
        <CompareButton active={false} onChange={vi.fn()} />
      </>
    )
    for (const button of screen.getAllByRole('button')) {
      expect(button.classList).toContain('icon-button')
      expect(button.classList).not.toContain('btn')
    }
    view.rerender(<CompareButton active onChange={vi.fn()} />)
    // With its word, it needs more than the width of a circle.
    expect(screen.getByText('Original').closest('button')?.classList).toContain('btn')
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

it('turns and selects all photos with keys', () => {
  const actions = { onTurn: vi.fn(), onSelectAll: vi.fn() }
  renderHook(() => useEditShortcuts(actions))
  fireEvent.keyDown(document.body, { key: 'r' })
  fireEvent.keyDown(document.body, { key: 'R', shiftKey: true })
  fireEvent.keyDown(document.body, { key: 'r', ctrlKey: true })
  expect(actions.onTurn.mock.calls).toEqual([[1], [3]])
  // Otherwise the browser marks all texts.
  expect(fireEvent.keyDown(document.body, { key: 'a', ctrlKey: true })).toBe(false)
  expect(fireEvent.keyDown(document.body, { key: 'a' })).toBe(true)
  expect(actions.onSelectAll).toHaveBeenCalledOnce()
})

it('keeps the Mac delete key off photos while a control or menu has it', () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel')
  const onRemove = vi.fn()
  renderHook(() => useEditShortcuts({ onRemove }))
  const view = render(
    <>
      <textarea />
      <select />
      <div role="slider" tabIndex={0} aria-label="Hue" aria-valuenow={0} />
    </>
  )
  for (const role of ['textbox', 'combobox', 'slider']) {
    const control = screen.getByRole(role)
    control.focus()
    fireEvent.keyDown(control, { key: 'Backspace' })
  }
  view.rerender(<div role="menu" />)
  fireEvent.keyDown(document.body, { key: 'Backspace' })
  expect(onRemove).not.toHaveBeenCalled()
  view.unmount()
  fireEvent.keyDown(document.body, { key: 'Backspace' })
  expect(onRemove).toHaveBeenCalledOnce()
})

it('lets only the active dialog handle editing and stack shortcuts', () => {
  const actions = { onStack: vi.fn(), onUnstack: vi.fn(), onTurn: vi.fn() }
  const { rerender } = renderHook((inDialog) => useEditShortcuts({ ...actions, inDialog }), {
    initialProps: false,
  })
  render(<div role="dialog" />)
  fireEvent.keyDown(document.body, { key: 'r' })
  expect(fireEvent.keyDown(document.body, { key: 'g', ctrlKey: true })).toBe(true)
  expect(actions.onTurn).not.toHaveBeenCalled()
  expect(actions.onStack).not.toHaveBeenCalled()

  rerender(true)
  fireEvent.keyDown(document.body, { key: 'r' })
  expect(fireEvent.keyDown(document.body, { key: 'g', ctrlKey: true })).toBe(false)
  expect(fireEvent.keyDown(document.body, { key: 'G', metaKey: true, shiftKey: true })).toBe(false)
  for (const action of Object.values(actions)) expect(action).toHaveBeenCalledOnce()
})

it('exports, shows the info and opens the edits with keys', () => {
  const actions = { onExport: vi.fn(), onInfo: vi.fn(), onEdit: vi.fn() }
  renderHook(() => useEditShortcuts(actions))
  for (const key of ['e', 'i', 'q']) fireEvent.keyDown(document.body, { key })
  // Corrects all photos.
  fireEvent.keyDown(document.body, { key: 'Q', shiftKey: true })
  for (const action of Object.values(actions)) expect(action).toHaveBeenCalledOnce()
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
