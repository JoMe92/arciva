import { useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OverflowMenu } from '../../components/OverflowMenu'
import ModalShell from '../../components/modals/ModalShell'
import { goBackOnPage, listenForBack, useBack } from '../back'

// jsdom draws nothing, so nothing is on top.
beforeEach(() => void (document.elementFromPoint = () => null))
afterEach(() => void Reflect.deleteProperty(document, 'elementFromPoint'))

function back() {
  let taken = false
  act(() => {
    taken = goBackOnPage()
  })
  return taken
}

function Page({ busy = false }: { busy?: boolean }) {
  const [selecting, setSelecting] = useState(true)
  const [cropping, setCropping] = useState(false)
  const [open, setOpen] = useState(true)
  useBack(selecting, () => setSelecting(false))
  useBack(cropping, () => setCropping(false))
  return (
    <>
      {selecting ? 'selecting' : null}
      {cropping ? 'cropping' : null}
      <button onClick={() => setCropping(true)}>Crop</button>
      {open ? (
        <ModalShell title="Export" onClose={() => setOpen(false)} closeDisabled={busy}>
          <OverflowMenu label="More" items={[{ key: 'a', label: 'Entry', onSelect: vi.fn() }]} />
        </ModalShell>
      ) : null}
    </>
  )
}

it('closes the menu, then the dialog, then ends what the page is busy with', () => {
  render(<Page />)
  fireEvent.click(screen.getByText('Crop'))
  fireEvent.click(screen.getByLabelText('More'))
  expect(screen.getByRole('menu')).toBeInTheDocument()

  expect(back()).toBe(true)
  expect(screen.queryByRole('menu')).toBeNull()
  expect(screen.getByRole('dialog')).toBeInTheDocument()

  expect(back()).toBe(true)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText(/cropping/)).toBeInTheDocument()

  expect(back()).toBe(true)
  expect(screen.queryByText(/cropping/)).toBeNull()
  expect(screen.getByText(/selecting/)).toBeInTheDocument()

  expect(back()).toBe(true)
  expect(screen.queryByText(/selecting/)).toBeNull()
  expect(back()).toBe(false)
})

it('stays in a dialog that is busy', () => {
  render(<Page busy />)
  expect(back()).toBe(true)
  expect(screen.getByRole('dialog')).toBeInTheDocument()
})

it('closes the layer that covers the others', () => {
  const closed: string[] = []
  render(
    <>
      <div role="dialog" aria-label="above" onKeyDown={() => closed.push('above')} />
      <div role="dialog" aria-label="below" onKeyDown={() => closed.push('below')} />
    </>
  )
  document.elementFromPoint = () => screen.getByLabelText('above')
  back()
  expect(closed).toEqual(['above'])
})

it('tells the app whether the page has gone back', () => {
  listenForBack()
  const ask = () => window.dispatchEvent(new Event('arciva:back', { cancelable: true }))
  expect(ask()).toBe(true)
  const { unmount } = render(<Page />)
  act(() => {
    expect(ask()).toBe(false)
  })
  unmount()
  expect(ask()).toBe(true)
})
