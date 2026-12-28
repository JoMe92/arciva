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
    <button onClick={() => void login('', '').catch(alert)}>Log in</button>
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

describe('a logout in the app for phones', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  let steps: string[] = []
  /** `unfinished`: the app has ended in the middle of an earlier logout. */
  const phone = (logout: () => Response | Promise<Response>, unfinished = false) => {
    steps = []
    vi.stubGlobal('Capacitor', {
      isNativePlatform: () => true,
      plugins: ['ArcivaOffline'],
      addListener: () => undefined,
      nativePromise: async (_: string, method: string, options?: { value?: boolean }) => {
        if (method === 'leaving' && options?.value === undefined) return { leaving: unfinished }
        if (method === 'clear') unfinished = false
        if (['leaving', 'clear', 'use'].includes(method))
          steps.push([method, options?.value].filter((part) => part !== undefined).join(' '))
        return {}
      },
    })
    vi.stubGlobal('fetch', async (url: string) => {
      if (url.endsWith('/auth/logout')) {
        steps.push('server')
        return logout()
      }
      if (url.endsWith('/auth/login')) steps.push('login')
      return url.endsWith('/auth/me') && unfinished
        ? Response.json({ detail: 'Nobody is logged in.' }, { status: 401 })
        : Response.json({ id: '1', email: 'me@example.com' })
    })
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Page />
        </AuthProvider>
      </QueryClientProvider>
    )
  }
  const done = () => new Response(null, { status: 204 })
  const noConnection = () => Promise.reject(new TypeError('Failed to fetch'))

  it('is noted before anything else happens', async () => {
    phone(done)
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Log in')).toBeTruthy()
    expect(steps).toEqual(['leaving true', 'server', 'clear'])
  })

  // With another account, the app would keep everything for that one from then on.
  it.each(['1', '2'])('is not undone by an answer from before it, for %s', async (id) => {
    phone(done)
    await screen.findByText('me@example.com')
    // The phone has shown the account of last time, and asks the server who is there now.
    let answer = (_: Response) => {}
    const now = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
    vi.stubGlobal('fetch', async (url: string) => (url.endsWith('/auth/me') ? now() : done()))
    act(() => void window.dispatchEvent(new CustomEvent(NEWER_ANSWER, { detail: '/auth/me' })))
    await waitFor(() => expect(now).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Log in')).toBeTruthy()
    await act(async () => answer(Response.json({ id, email: 'me@example.com' })))
    await act(() => new Promise((settled) => setTimeout(settled, 50)))
    expect(screen.getByText('Log in')).toBeTruthy()
    expect(steps).toEqual(['leaving true', 'clear'])
  })

  it('is taken back if the server does not end the session', async () => {
    alert.mockClear()
    phone(noConnection)
    fireEvent.click(await screen.findByRole('button', { name: 'Log out' }))
    await waitFor(() => expect(alert).toHaveBeenCalled())
    expect(steps).toEqual(['leaving true', 'server', 'leaving false'])
    expect(screen.getByText('me@example.com')).toBeTruthy()
  })

  it('is finished at the next start, as soon as there is a connection', async () => {
    let answer: () => Response | Promise<Response> = noConnection
    phone(() => answer(), true)
    expect(await screen.findByText('Log in')).toBeTruthy()
    await waitFor(() => expect(steps).toEqual(['server']))
    answer = done
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(steps).toEqual(['server', 'server', 'clear']))
  })

  it('is finished before the next login', async () => {
    let answer: () => Response | Promise<Response> = noConnection
    phone(() => answer(), true)
    await waitFor(() => expect(steps).toEqual(['server']))
    answer = done
    fireEvent.click(await screen.findByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('me@example.com')).toBeTruthy()
    expect(steps).toEqual(['server', 'server', 'clear', 'login', 'use'])
  })

  it('stops the login while the server cannot finish it, and says why', async () => {
    alert.mockClear()
    const failed = () => Response.json({ detail: 'Out of order' }, { status: 500 })
    let answer: () => Response | Promise<Response> = failed
    phone(() => answer(), true)
    await waitFor(() => expect(steps).toEqual(['server']))
    fireEvent.click(await screen.findByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1))
    const error = alert.mock.calls[0][0] as Error & { status?: number }
    expect(error.message).toMatch(/the last logout on this phone is not finished.*Out of order/)
    expect(error.status).toBeUndefined()
    expect(steps).toEqual(['server', 'server'])

    answer = done
    fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByText('me@example.com')).toBeTruthy()
    expect(steps).toEqual(['server', 'server', 'server', 'clear', 'login', 'use'])
  })
})
