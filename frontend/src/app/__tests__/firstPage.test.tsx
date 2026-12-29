// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { showFirstPage } from '../firstPage'
import { allowsServer } from '../../shared/native'
import { FakePhone } from '../../shared/library/__tests__/fakePhone'

/** What the app for phones shows first while no server is chosen. */

vi.mock('../App', () => ({ default: () => <p>All of Arciva</p> }))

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

it('only asks for an address after choosing a server and lets the user go back', async () => {
  phone.alone = false
  start()
  fireEvent.click(await screen.findByRole('button', { name: 'Connect with your server' }))
  expect(screen.getByLabelText('Address')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.queryByLabelText('Address')).toBeNull()
  expect(phone.alone).toBe(false)
})

it('keeps the form in older apps', async () => {
  start()
  expect(await screen.findByLabelText('Address')).toBeInTheDocument()
  expect(screen.queryByText('Use on this phone')).toBeNull()
})

it('opens the network-free installation directly and hides the connection option', async () => {
  phone.alone = true
  phone.canConnect = false
  start()
  expect(await screen.findByText('All of Arciva')).toBeInTheDocument()
  expect(allowsServer()).toBe(false)
})
