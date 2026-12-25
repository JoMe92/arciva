import { afterEach, beforeEach, expect, it } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import AppLockSettings from '../AppLockSettings'

const app = window as Window & { Capacitor?: unknown }
let possible: boolean
let enabled: boolean
/** Whether the user shows their fingerprint when the phone asks for it. */
let isOwner: boolean

beforeEach(() => {
  possible = true
  enabled = false
  isOwner = true
  app.Capacitor = {
    isNativePlatform: () => true,
    nativePromise: async (_plugin: string, method: string, options: { enabled?: boolean }) => {
      if (method === 'change' && isOwner) enabled = options.enabled!
      return { possible, enabled }
    },
  }
})

afterEach(() => {
  delete app.Capacitor
})

const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <AppLockSettings />
    </QueryClientProvider>
  )
const lock = () => screen.findByRole('switch', { name: 'Lock Arciva on this phone' })

it('is not there in a browser', () => {
  delete app.Capacitor
  expect(show().container).toBeEmptyDOMElement()
})

it('is not there in an app without this part', () => {
  app.Capacitor = { isNativePlatform: () => true, plugins: ['ArcivaServer'] }
  expect(show().container).toBeEmptyDOMElement()
})

it('is turned on after the phone knows its owner', async () => {
  show()
  fireEvent.click(await lock())
  await waitFor(async () => expect(await lock()).toBeEnabled())
  expect(await lock()).toBeChecked()
})

it('stays on if somebody else wants to turn it off', async () => {
  enabled = true
  isOwner = false
  show()
  fireEvent.click(await lock())
  await waitFor(async () => expect(await lock()).toBeEnabled())
  expect(await lock()).toBeChecked()
})

it('says what is missing on a phone without a screen lock', async () => {
  possible = false
  show()
  expect(await lock()).toBeDisabled()
  expect(screen.getByText(/Set up a screen lock/)).toBeInTheDocument()
})
