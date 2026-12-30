import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ContextMenu from '../ContextMenu'
import { menuPlace } from '../menuPlace'

const place = { x: 10, y: 10, keyboard: true, touch: false }

function open(props: Partial<React.ComponentProps<typeof ContextMenu>> = {}) {
  const onClose = vi.fn()
  const onSelect = vi.fn()
  render(
    <ContextMenu
      place={place}
      label="Photo"
      title="3 photos"
      top={
        <div data-menu-row>
          <button type="button" role="menuitemradio" aria-checked="true">
            One
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked="false">
            Two
          </button>
        </div>
      }
      items={[
        { key: 'edit', label: 'Edit', shortcut: 'Q', onSelect },
        { key: 'export', label: 'Export', onSelect: vi.fn() },
        { key: 'trash', label: 'Move to trash', separated: true, onSelect: vi.fn() },
      ]}
      onClose={onClose}
      {...props}
    />
  )
  return { onClose, onSelect, menu: screen.getByRole('menu', { name: 'Photo' }) }
}

const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key })

describe('ContextMenu', () => {
  it('shows what it is about, and the shortcuts', () => {
    open()
    expect(screen.getByText('3 photos')).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveTextContent('Q')
  })

  it('is used with the arrow keys, where a row is one line', () => {
    open()
    expect(document.activeElement).toHaveTextContent('One')
    press('ArrowRight')
    expect(document.activeElement).toHaveTextContent('Two')
    press('ArrowDown')
    expect(document.activeElement).toHaveTextContent('Edit')
    press('ArrowUp')
    expect(document.activeElement).toHaveTextContent('One')
    press('ArrowUp')
    expect(document.activeElement).toHaveTextContent('Move to trash')
    press('Home')
    expect(document.activeElement).toHaveTextContent('One')
    press('m')
    expect(document.activeElement).toHaveTextContent('Move to trash')
  })

  it('chooses no entry before the arrow keys are used with a mouse', () => {
    const { menu } = open({ place: { ...place, keyboard: false } })
    expect(menu).toHaveFocus()
    press('ArrowDown')
    expect(document.activeElement).toHaveTextContent('One')
  })

  it('only moves among menu entries, ignoring unrelated buttons', () => {
    open({ top: <button type="button">Unrelated</button> })
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus()
    press('ArrowUp')
    expect(screen.getByRole('menuitem', { name: 'Move to trash' })).toHaveFocus()
    press('ArrowDown')
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus()
  })

  it('keeps the rating row alone without a trailing line when no command is usable', () => {
    open({ items: [{ key: 'edit', label: 'Edit', disabled: true, onSelect: vi.fn() }] })
    expect(screen.getByRole('menuitemradio', { name: 'One' })).toHaveFocus()
    expect(screen.queryByRole('menuitem')).toBeNull()
    expect(screen.queryByRole('separator')).toBeNull()
  })

  it('recovers focus when an entry disappears and closes after the last one', () => {
    const onClose = vi.fn()
    const edit = { key: 'edit', label: 'Edit', onSelect: vi.fn() }
    const save = { key: 'save', label: 'Save', onSelect: vi.fn() }
    const props = { place, label: 'Photo', onClose }
    const { rerender } = render(<ContextMenu {...props} items={[edit, save]} />)
    expect(screen.getByRole('menuitem', { name: 'Edit' })).toHaveFocus()
    rerender(<ContextMenu {...props} items={[save]} />)
    expect(screen.getByRole('menuitem', { name: 'Save' })).toHaveFocus()
    rerender(<ContextMenu {...props} items={[]} />)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('keeps its keys from the shortcuts of the page', () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    const { onClose } = open()
    press('x')
    press('Escape')
    window.removeEventListener('keydown', behind)
    expect(behind).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('closes before an entry does its work, and with a click beside it', () => {
    const { onClose, onSelect, menu } = open()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(onSelect).toHaveBeenCalledOnce()
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(onSelect.mock.invocationCallOrder[0])
    fireEvent.click(menu.parentElement!)
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('gives the focus back', () => {
    const button = document.body.appendChild(document.createElement('button'))
    button.focus()
    const { unmount } = render(
      <ContextMenu
        place={place}
        label="Page"
        items={[{ key: 'edit', label: 'Edit', onSelect: vi.fn() }]}
        onClose={() => undefined}
      />
    )
    expect(screen.getByRole('menuitem')).toHaveFocus()
    unmount()
    expect(button).toHaveFocus()
    button.remove()
  })
})

describe('menuPlace', () => {
  afterEach(() => document.body.replaceChildren())

  const rightClick = (target: Element, init: MouseEventInit = {}) => {
    const event = new MouseEvent('contextmenu', { cancelable: true, button: 2, ...init })
    target.dispatchEvent(event)
    return { found: menuPlace(event), prevented: event.defaultPrevented }
  }

  it('takes the place of the menu of the browser', () => {
    const target = document.body.appendChild(document.createElement('div'))
    expect(rightClick(target, { clientX: 5, clientY: 7 })).toEqual({
      found: { x: 5, y: 7, keyboard: false, touch: false },
      prevented: true,
    })
  })

  it('leaves fields and Shift to the browser', () => {
    const field = document.body.appendChild(document.createElement('input'))
    const target = document.body.appendChild(document.createElement('div'))
    expect(rightClick(field)).toEqual({ found: null, prevented: false })
    expect(rightClick(target, { shiftKey: true })).toEqual({ found: null, prevented: false })
  })
})
