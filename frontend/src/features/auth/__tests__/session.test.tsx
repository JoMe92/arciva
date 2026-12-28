import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NEWER_ANSWER } from '../../../shared/api/early'
import { request } from '../../../shared/api/request'
import { exportSelectedPhotos } from '../../../shared/api/exports'
import { initDirectUpload } from '../../../shared/api/uploads'
import { putUnsent, setDraft, useDraft, useUnsent } from '../../agent/agentStore'
import { startImport, useImport } from '../../hub/importPhotos'
import { AuthProvider, useAuth } from '../AuthContext'

const alert = vi.fn()
const ACTIONS: Record<string, () => Promise<unknown>> = {
  Save: () => request('/v1/projects', { method: 'POST' }),
  Import: () => initDirectUpload({ filename: 'a.jpg', sizeBytes: 1, mimeType: 'image/jpeg' }),
  Export: () =>
    exportSelectedPhotos({
      projectId: '1',
      photoIds: ['1'],
      namePattern: '',
      watermark: { text: '' },
    } as Parameters<typeof exportSelectedPhotos>[0]),
}

function Page() {
  const { user, login, logout } = useAuth()
  const left = useImport()?.total ?? 0
  return user ? (
    <>
      <p>{user.email}</p>
      <p>{left} photos left</p>
      {Object.entries(ACTIONS).map(([name, run]) => (
        <button key={name} onClick={() => void run().catch(() => {})}>
          {name}
        </button>
      ))}
      <button onClick={() => void logout().catch(alert)}>Log out</button>
    </>
  ) : (
    <button onClick={() => void login('', '')}>Log in</button>
  )
}

const show = async (next = '1') => {
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('/auth/me')
      ? Response.json({ id: '1', email: 'me@example.com' })
      : url.endsWith('/auth/login')
        ? Response.json({ id: next, email: `${next}@example.com` })
        : Response.json({ detail: 'Not authenticated' }, { status: 401 })
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Page />
      </AuthProvider>
    </QueryClientProvider>
  )
  await screen.findByText('me@example.com')
}

describe('a session that ended on the server', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it.each([...Object.keys(ACTIONS), 'Log out'])(
    'leads to the log in page after "%s"',
    async (name) => {
      await show()
      fireEvent.click(screen.getByRole('button', { name }))
      expect(await screen.findByText('Log in')).toBeTruthy()
      expect(alert).not.toHaveBeenCalled()
    }
  )

  it.each([
    ['1', '1 photos left'],
    ['2', '0 photos left'],
  ])('keeps the import only for the same account: %s', async (next, left) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await show(next)
    await act(async () => startImport([new File(['a'], 'a.jpg')], new QueryClient()))
    fireEvent.click(await screen.findByRole('button', { name: 'Log in' }))
    await screen.findByText(`${next}@example.com`)
    await waitFor(() => expect(screen.getByText(left)).toBeTruthy())
  })

  it('leaves no shared photos behind after "Log out"', async () => {
    const forget = vi.fn(async () => true)
    vi.stubGlobal('caches', { delete: forget })
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Log in')).toBeTruthy()
    expect(forget).toHaveBeenCalledWith('arciva-shared')
  })

  it('leaves no requests to the assistant behind after "Log out"', async () => {
    const problem = 'No connection'
    putUnsent({ id: 'r1', chat: 'c1', text: 'My wedding', context: {}, pictures: [], problem })
    setDraft('Another secret')
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Log in')).toBeTruthy()
    const left = renderHook(() => [useDraft(), useUnsent()]).result
    await waitFor(() => expect(left.current).toEqual(['', []]))
  })
})

describe('an app that starts with the account of last time', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  const startWith = async (now: Response) => {
    await show()
    vi.stubGlobal('fetch', async () => now)
    act(() => {
      window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: '/auth/me' }))
    })
  }

  it('shows the login if the session is over', async () => {
    await startWith(Response.json({ detail: 'Not authenticated' }, { status: 401 }))
    expect(await screen.findByText('Log in')).toBeTruthy()
  })

  it('shows what changed in the account', async () => {
    await startWith(Response.json({ id: '1', email: 'new@example.com' }))
    expect(await screen.findByText('new@example.com')).toBeTruthy()
  })

  it('gives what it keeps to the new account if it ended in the middle of a login', async () => {
    const calls: [string, unknown][] = []
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => true,
      plugins: ['ArcivaOffline'],
      addListener: () => undefined,
      nativePromise: async (_: string, method: string, options: unknown) => {
        calls.push([method, options])
        return {}
      },
    })
    await startWith(Response.json({ id: '2', email: 'other@example.com' }))
    expect(await screen.findByText('other@example.com')).toBeTruthy()
    expect(calls).toContainEqual(['use', { account: '2' }])
  })

  it('forgets the photos of another account', async () => {
    const clear = vi.spyOn(QueryClient.prototype, 'clear')
    await startWith(Response.json({ id: '2', email: 'other@example.com' }))
    expect(await screen.findByText('other@example.com')).toBeTruthy()
    expect(clear).toHaveBeenCalled()
    clear.mockRestore()
  })
})
