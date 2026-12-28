// @vitest-environment-options { "url": "https://arciva.invalid/" }
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { showFirstPage } from '../firstPage'
import { FakePhone } from '../../shared/library/__tests__/fakePhone'

/** What the app for phones shows first while no server is chosen. */

vi.mock('../App', () => ({ default: () => <p>All of Arciva</p> }))

let phone: FakePhone
beforeEach(() => {
  phone = new FakePhone('')
})
afterEach(() => phone.remove())
const start = () => showFirstPage((page) => void render(page))

it('shows the library of the phone after the user has chosen it', async () => {
  phone.alone = true
  start()
  expect(await screen.findByText('All of Arciva')).toBeInTheDocument()
})

it.each([
  ['nobody has chosen yet', false],
  ['the app is older', undefined],
])('asks for the address of the server if %s', async (_, alone) => {
  phone.alone = alone
  start()
  expect(await screen.findByText('Connect with your server')).toBeInTheDocument()
  expect(screen.queryByText('All of Arciva')).toBeNull()
})
