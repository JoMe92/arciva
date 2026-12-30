import { expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { createPortal } from 'react-dom'
import ModalShell from '../ModalShell'

const names = () => screen.getAllByRole('button').map((button) => button.textContent)

it('ends with "Cancel" and the action, which is the only filled button', () => {
  const onPrimary = vi.fn()
  render(
    <ModalShell title="Print" onClose={vi.fn()} onPrimary={onPrimary} primaryLabel="Create PDF">
      Pages
    </ModalShell>
  )
  expect(names().slice(1)).toEqual(['Cancel', 'Create PDF'])
  expect(screen.getByRole('button', { name: 'Cancel' }).className).toBe('btn btn--secondary')
  expect(screen.getByRole('button', { name: 'Create PDF' }).className).toBe('btn btn--primary')
  fireEvent.click(screen.getByRole('button', { name: 'Create PDF' }))
  expect(onPrimary).toHaveBeenCalledOnce()
})

it('ends with "Done" alone when it saves itself, and never fills it', () => {
  const onClose = vi.fn()
  render(
    <ModalShell title="All pages" onClose={onClose} done>
      Pages
    </ModalShell>
  )
  expect(names().slice(1)).toEqual(['Done'])
  const done = screen.getByRole('button', { name: 'Done' })
  expect(done.className).toBe('btn btn--secondary')
  fireEvent.click(done)
  expect(onClose).toHaveBeenCalledOnce()
})

it('keeps what else the footer has before "Done", and holds it while busy', () => {
  render(
    <ModalShell
      title="Import queue"
      onClose={vi.fn()}
      closeDisabled
      done
      footerRight={<button type="button">Pause</button>}
    >
      Folders
    </ModalShell>
  )
  expect(names().slice(1)).toEqual(['Pause', 'Done'])
  expect(screen.getByRole('button', { name: 'Done' })).toHaveProperty('disabled', true)
})

it('says "Close" where it only shows something', () => {
  render(
    <ModalShell title="Info" onClose={vi.fn()}>
      Facts
    </ModalShell>
  )
  expect(names().slice(1)).toEqual(['Close'])
})

it.each([
  ['Cancel', { danger: true, primaryLabel: 'Delete', onPrimary: vi.fn() }],
  ['Close', {}],
  ['Done', { done: true }],
] as const)('disables the default "%s" only while closing is blocked', (name, props) => {
  const onClose = vi.fn()
  const dialog = (busy: boolean) => (
    <ModalShell title="Gallery" onClose={onClose} closeDisabled={busy} {...props}>
      Photos
    </ModalShell>
  )
  const { rerender } = render(dialog(true))
  const button = screen.getByRole('button', { name })
  fireEvent.click(button)
  expect(onClose).not.toHaveBeenCalled()
  expect(button).toBeDisabled()

  rerender(dialog(false))
  expect(button).toBeEnabled()
  fireEvent.click(button)
  expect(onClose).toHaveBeenCalledOnce()
})

it('keeps Escape in a busy confirmation above another dialog', () => {
  const closeSettings = vi.fn()
  const onClose = vi.fn()
  render(
    <ModalShell title="Settings" onClose={closeSettings} done>
      {createPortal(
        <ModalShell title="Disconnect" onClose={onClose} danger closeDisabled>
          Disconnecting…
        </ModalShell>,
        document.body
      )}
    </ModalShell>
  )
  const close = screen.getByRole('button', { name: 'Close Disconnect' })
  expect(close).toBeDisabled()
  fireEvent.click(close)
  fireEvent.keyDown(screen.getByRole('dialog', { name: 'Disconnect' }), { key: 'Escape' })
  expect(onClose).not.toHaveBeenCalled()
  expect(closeSettings).not.toHaveBeenCalled()
})

it('leaves a custom action that stops work available while closing is blocked', () => {
  const onClose = vi.fn()
  const abort = vi.fn()
  render(
    <ModalShell
      title="Exporting…"
      onClose={onClose}
      closeDisabled
      footerRight={
        <button type="button" onClick={abort}>
          Cancel export
        </button>
      }
    >
      1 of 3 photos
    </ModalShell>
  )
  fireEvent.click(screen.getByRole('button', { name: 'Cancel export' }))
  expect(abort).toHaveBeenCalledOnce()
  expect(onClose).not.toHaveBeenCalled()
})

it('has the same round "×" in every header, named after the dialog', () => {
  const onClose = vi.fn()
  render(
    <ModalShell title="Info" onClose={onClose}>
      Facts
    </ModalShell>
  )
  const close = screen.getByRole('button', { name: 'Close Info' })
  expect(close.className).toBe('icon-button')
  expect(close.title).toBe('Close Info')
  fireEvent.click(close)
  expect(onClose).toHaveBeenCalledOnce()
})
