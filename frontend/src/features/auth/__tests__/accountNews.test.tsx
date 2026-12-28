import { act, fireEvent, render, screen } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { Link, MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { AuthUser } from '../../../shared/api/auth'
import NewDeviceNotice from '../NewDeviceNotice'

const auth = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  return {
    user: {} as AuthUser,
    listen: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    noteChange: (change: Partial<AuthUser>) => {
      auth.user = { ...auth.user, ...change }
      listeners.forEach((listener) => listener())
    },
  }
})
vi.mock('../AuthContext', () => ({
  useAuth: () => ({
    user: useSyncExternalStore(auth.listen, () => auth.user),
    noteChange: auth.noteChange,
  }),
}))

const me: AuthUser = {
  id: '1',
  email: 'me@example.com',
  is_owner: true,
  second_factor: false,
  new_devices: 0,
  login_changes: [],
}
const server = { answer: me, asked: 0 }

const App = () => (
  <MemoryRouter>
    <Link to="/library">Library</Link>
    <Link to="/">Projects</Link>
    <NewDeviceNotice />
  </MemoryRouter>
)

const goTo = (name: string) => act(async () => void fireEvent.click(screen.getByText(name)))
const comeBack = () => act(async () => void fireEvent.focus(window))
const later = (ms: number) => act(async () => void vi.advanceTimersByTime(ms))

beforeEach(() => {
  vi.useFakeTimers()
  auth.user = me
  Object.assign(server, { answer: { ...me, new_devices: 1 }, asked: 0 })
  vi.stubGlobal('fetch', async () => {
    server.asked += 1
    return Response.json(server.answer)
  })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each([
  ['with the next page', () => goTo('Library')],
  ['when the window comes back', comeBack],
])('tells about a login from another device %s', async (_, move) => {
  render(<App />)
  expect(screen.queryByRole('alert')).toBeNull()
  await move()
  expect(screen.getByRole('alert')).toHaveTextContent('New device logged in')
})

it('asks at most once a minute', async () => {
  render(<App />)
  expect(server.asked).toBe(0)
  await goTo('Library')
  await comeBack()
  await goTo('Projects')
  expect(server.asked).toBe(1)
  await later(60_000)
  await goTo('Library')
  expect(server.asked).toBe(2)
})

it('shows a newer login although the last message was put off', async () => {
  render(<App />)
  await comeBack()
  fireEvent.click(screen.getByRole('button', { name: 'Ask me later' }))
  await later(60_000)
  await comeBack()
  expect(screen.queryByRole('alert')).toBeNull()
  server.answer = { ...me, new_devices: 2 }
  await later(60_000)
  await comeBack()
  expect(screen.getByRole('alert')).toHaveTextContent('2 new devices logged in')
})

it('leaves out the news of another account', async () => {
  server.answer = { ...me, id: '2', new_devices: 1 }
  render(<App />)
  await comeBack()
  expect(server.asked).toBe(1)
  expect(screen.queryByRole('alert')).toBeNull()
})
