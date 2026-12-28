import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../../../app/App'
import { AuthProvider, useAuth } from '../AuthContext'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const USER = { id: '1', email: 'me@example.com', is_owner: true, second_factor: false }
const loggedIn = () => Response.json(USER)
const loggedOut = () => Response.json({ detail: 'Not authenticated' }, { status: 401 })
const noNetwork = () => Promise.reject(new TypeError('Failed to fetch'))

/** What the server says to "who is logged in?". Everything else has no answer of interest. */
let answer: () => Response | Promise<Response>
let asked = 0

beforeEach(() => {
  asked = 0
  vi.useFakeTimers({ shouldAdvanceTime: true })
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/auth/me')) {
      asked += 1
      return answer()
    }
    return url.endsWith('/auth/logout')
      ? new Response(null, { status: 204 })
      : Response.json({ open: false, needs_code: false })
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function Page() {
  const { user, initializing, waitsFor, logout } = useAuth()
  if (initializing) return <p>{`waits for ${waitsFor}`}</p>
  return user ? <button onClick={() => void logout()}>{user.email}</button> : <p>login</p>
}
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Page />
      </AuthProvider>
    </QueryClientProvider>
  )

it('says that there is no connection instead of asking for the password', async () => {
  answer = noNetwork
  render(<App />)
  expect(await screen.findByText('No connection', {}, { timeout: 3000 })).toBeInTheDocument()
  expect(screen.queryByLabelText('Email')).toBeNull()

  // The server says that nobody is logged in, and only now there is a login.
  answer = loggedOut
  act(() => void window.dispatchEvent(new Event('online')))
  expect(await screen.findByLabelText('Email', {}, { timeout: 3000 })).toBeInTheDocument()
  expect(screen.queryByText('No connection')).toBeNull()
})

it('goes on with the account as soon as the connection is back', async () => {
  answer = noNetwork
  show()
  await screen.findByText('waits for connection', {}, { timeout: 3000 })
  answer = loggedIn
  act(() => void window.dispatchEvent(new Event('online')))
  expect(await screen.findByText(USER.email, {}, { timeout: 3000 })).toBeInTheDocument()
})

it.each([500, 502])('waits for a server that answers with %i, and asks again', async (status) => {
  // A proxy in front of a server that starts again sends a page of its own.
  answer = () => new Response('<html>Bad gateway</html>', { status })
  show()
  await screen.findByText('waits for server', {}, { timeout: 3000 })
  const before = asked
  answer = loggedIn
  // Nothing tells the browser that the server is there again.
  await act(() => vi.advanceTimersByTimeAsync(5_000))
  expect(await screen.findByText(USER.email, {}, { timeout: 3000 })).toBeInTheDocument()
  expect(asked).toBe(before + 1)
})

it('takes the page of a network that wants a login for no answer', async () => {
  answer = () => new Response('<html>Welcome to our hotel</html>', { status: 200 })
  show()
  expect(await screen.findByText('waits for connection', {}, { timeout: 3000 })).toBeVisible()
})

it('shows the login at once if the server says that nobody is logged in', async () => {
  answer = loggedOut
  show()
  expect(await screen.findByText('login', {}, { timeout: 3000 })).toBeInTheDocument()
  expect(asked).toBe(1)
})

it('shows nothing of an account that was logged out before', async () => {
  answer = loggedIn
  const { unmount } = show()
  fireEvent.click(await screen.findByText(USER.email, {}, { timeout: 3000 }))
  await waitFor(() => expect(screen.getByText('login')).toBeInTheDocument())
  unmount()

  answer = noNetwork
  show()
  await screen.findByText('waits for connection', {}, { timeout: 3000 })
  expect(screen.queryByText(USER.email)).toBeNull()
  answer = loggedOut
  await act(() => vi.advanceTimersByTimeAsync(5_000))
  expect(await screen.findByText('login', {}, { timeout: 3000 })).toBeInTheDocument()
})

it('says in the app for phones that there is no connection, where the phone answers with 503', async () => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  answer = () => Response.json({ detail: 'There is no connection to the server' }, { status: 503 })
  show()
  expect(await screen.findByText('waits for connection', {}, { timeout: 3000 })).toBeInTheDocument()
})
