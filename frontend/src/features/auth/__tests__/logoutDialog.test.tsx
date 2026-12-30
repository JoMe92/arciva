import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { BeforeLogout } from '../../../shared/library'
import { AuthProvider, useAuth } from '../AuthContext'

const app = vi.hoisted(() => ({
  isOffered: true,
  library: null as BeforeLogout | null,
  failure: null as string | null,
  unread: null as string | null,
  stuck: null as string | null,
  done: [] as string[],
}))
vi.mock('../../../shared/native', async (original) => ({
  ...(await original<object>()),
  canBeAlone() {
    return app.isOffered
  },
  disconnectServer: async (alone: boolean) => {
    app.done.push(`disconnect ${alone}`)
    if (app.stuck) throw new Error(app.stuck)
  },
}))
vi.mock('../../../shared/library', async (original) => ({
  ...(await original<object>()),
  beforeLogout: async () => app.library,
  bringHere: async () => {
    if (app.unread) throw new Error(app.unread)
    app.done.push('bring')
  },
  partLibrary: async (goodbye: string) => {
    app.done.push(goodbye)
    if (app.failure) throw new Error(app.failure)
  },
}))

function Page() {
  const { user, logout } = useAuth()
  return user ? <button onClick={() => void logout()}>Leave</button> : <p>Login</p>
}

const show = async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Page />
      </AuthProvider>
    </QueryClientProvider>
  )
  fireEvent.click(await screen.findByText('Leave'))
}

beforeEach(() => {
  Object.assign(app, { isOffered: true, failure: null, unread: null, stuck: null, done: [] })
  app.library = { photos: 3, unsent: 2, canStay: true }
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/auth/logout')) app.done.push('session')
    return url.endsWith('/auth/me')
      ? Response.json({ id: '1', email: 'me@example.com' })
      : new Response(null, { status: 204 })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('is as before while nobody can use the phone without a server', async () => {
  app.isOffered = false
  await show()
  expect(await screen.findByText('Login')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(app.done).toEqual(['session'])
})

it('asks nothing if the phone has no library', async () => {
  app.library = null
  await show()
  expect(await screen.findByText('Login')).toBeInTheDocument()
  expect(app.done).toEqual(['session'])
})

it('suggests to keep the library locked, and says what only the phone has', async () => {
  await show()
  const dialog = await screen.findByRole('dialog', { name: 'Log out' })
  expect(dialog).toHaveTextContent('2 changes are only on this phone')
  expect(dialog).toHaveTextContent('needs this server and this account')
  expect(dialog).toHaveTextContent('Only projects with photos in the gallery of this phone appear')
  expect(within(dialog).getByRole('radio', { name: /Keep locked/ })).toBeChecked()
  expect(app.done).toEqual([])
  fireEvent.click(within(dialog).getByRole('button', { name: 'Log out' }))
  expect(await screen.findByText('Login')).toBeInTheDocument()
  expect(app.done).toEqual(['session'])
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

it('opens the library on the phone once the session has ended', async () => {
  await show()
  fireEvent.click(await screen.findByRole('radio', { name: /Open on this phone/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  await waitFor(() => expect(app.done).toEqual(['bring', 'session', 'phone', 'disconnect true']))
})

it('stays logged in if the server does not say what the phone needs', async () => {
  app.unread = 'No answer'
  await show()
  fireEvent.click(await screen.findByRole('radio', { name: /Open on this phone/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not log out. No answer')
  expect(app.done).toEqual([])
})

it('cannot leave two libraries to the phone', async () => {
  app.library = { photos: 3, unsent: 0, canStay: false }
  await show()
  expect(await screen.findByRole('radio', { name: /Open on this phone/ })).toBeDisabled()
})

it('removes the library only after a second question', async () => {
  await show()
  fireEvent.click(await screen.findByRole('radio', { name: /Remove from Arciva/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  const second = screen.getByRole('dialog', { name: 'Remove from Arciva' })
  expect(second).toHaveTextContent('2 changes have not reached the server and are gone for good.')
  expect(app.done).toEqual([])
  fireEvent.click(within(second).getByRole('button', { name: 'Cancel' }))
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
  fireEvent.click(screen.getByRole('button', { name: 'Remove and log out' }))
  await waitFor(() => expect(app.done).toEqual(['session', 'remove']))
})

it('says that the library is locked if it could not be opened, and does not leave the server', async () => {
  app.failure = 'No space'
  await show()
  fireEvent.click(await screen.findByRole('radio', { name: /Open on this phone/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  const dialog = await screen.findByRole('dialog', { name: 'You are logged out' })
  expect(dialog).toHaveTextContent('What is left of it is locked. No space')
  expect(screen.getByText('Login')).toBeInTheDocument()
  expect(app.done).toEqual(['bring', 'session', 'phone'])
})

it('does not say that the logout has failed if only the way out of the server did', async () => {
  app.stuck = 'No answer'
  await show()
  fireEvent.click(await screen.findByRole('radio', { name: /Open on this phone/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
  const dialog = await screen.findByRole('dialog', { name: 'You are logged out' })
  expect(dialog).toHaveTextContent('could not leave the server')
  expect(dialog).toHaveTextContent('comes back when you log in to this account again. No answer')
  expect(dialog).not.toHaveTextContent('Could not log out')
  expect(screen.getByText('Login')).toBeInTheDocument()
})
