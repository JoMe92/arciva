// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { showFirstPage } from '../firstPage'
import { listenForBack } from '../../shared/back'
import { connectServer } from '../../shared/connectServer'
import { allowsServer } from '../../shared/native'
import { FakePhone } from '../../shared/library/__tests__/fakePhone'

/** What the app for phones shows first while no server is chosen. */

vi.mock('../App', () => ({ default: () => <p>All of Arciva</p> }))
vi.mock(import('../../shared/connectServer'), async (original) => ({
  ...(await original()),
  connectServer: vi.fn(),
}))

listenForBack()
function phoneBack() {
  const back = new Event('arciva:back', { cancelable: true })
  fireEvent(window, back)
  return back.defaultPrevented
}

let phone: FakePhone
beforeEach(() => {
  phone = new FakePhone('')
})
afterEach(() => phone.remove())
const start = () => {
  const { rerender } = render(<></>)
  showFirstPage(rerender)
}

it('shows the library of the phone after the user has chosen it', async () => {
  phone.alone = true
  start()
  expect(await screen.findByText('All of Arciva')).toBeInTheDocument()
})

it('opens the phone without an address, and remembers that choice', async () => {
  phone.alone = false
  start()
  const here = await screen.findByRole('button', { name: 'Use on this phone' })
  expect(screen.queryByLabelText('Address')).toBeNull()
  fireEvent.click(here)
  expect(await screen.findByText('All of Arciva')).toBeInTheDocument()
  expect(phone.alone).toBe(true)
})

async function chooseServer() {
  phone.alone = false
  start()
  fireEvent.click(await screen.findByRole('button', { name: 'Connect with your server' }))
}

it('only asks for an address after choosing a server and lets the user go back', async () => {
  await chooseServer()
  expect(screen.getByLabelText('Address')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.queryByLabelText('Address')).toBeNull()
  expect(phone.alone).toBe(false)
})

it('returns to the choice on Android Back and leaves the next press to Android', async () => {
  await chooseServer()
  expect(phoneBack()).toBe(true)
  expect(screen.getByRole('button', { name: 'Use on this phone' })).toBeEnabled()
  expect(screen.queryByLabelText('Address')).toBeNull()
  expect(phoneBack()).toBe(false)
  expect(phone.alone).toBe(false)
})

it('keeps the form open on Android Back while connecting and allows Back after failure', async () => {
  await chooseServer()
  let fail!: (error: Error) => void
  vi.mocked(connectServer).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)))
  fireEvent.change(screen.getByLabelText('Address'), { target: { value: 'photos.example.com' } })
  fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
  expect(screen.getByRole('button', { name: 'Back' })).toBeDisabled()
  expect(phoneBack()).toBe(true)
  expect(screen.getByLabelText('Address')).toHaveValue('photos.example.com')

  fail(new Error('No server answers at this address. Is this device in the same network?'))
  expect(await screen.findByRole('button', { name: 'Connect' })).toBeEnabled()
  await waitFor(() => expect(screen.getByLabelText('Address')).toHaveFocus())
  expect(screen.getByRole('button', { name: 'Back' })).toBeEnabled()
  expect(phoneBack()).toBe(true)
  expect(screen.getByRole('button', { name: 'Use on this phone' })).toBeEnabled()
})

it('keeps the form in older apps', async () => {
  start()
  expect(await screen.findByLabelText('Address')).toBeInTheDocument()
  expect(screen.queryByText('Use on this phone')).toBeNull()
  expect(phoneBack()).toBe(false)
})

it('opens the network-free installation directly and hides the connection option', async () => {
  phone.alone = true
  phone.canConnect = false
  start()
  expect(await screen.findByText('All of Arciva')).toBeInTheDocument()
  expect(allowsServer()).toBe(false)
})
