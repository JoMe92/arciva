import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NEWER_ANSWER } from '../../../shared/api/early'
import { request } from '../../../shared/api/request'
import { exportSelectedPhotos } from '../../../shared/api/exports'
import { initDirectUpload } from '../../../shared/api/uploads'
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
  const { user, logout } = useAuth()
  return user ? (
    <>
      <p>{user.email}</p>
      {Object.entries(ACTIONS).map(([name, run]) => (
        <button key={name} onClick={() => void run().catch(() => {})}>
          {name}
        </button>
      ))}
      <button onClick={() => void logout().catch(alert)}>Log out</button>
    </>
  ) : (
    <p>Log in</p>
  )
}

const show = async () => {
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('/auth/me')
      ? Response.json({ id: '1', email: 'me@example.com' })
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

  it('leaves no shared photos behind after "Log out"', async () => {
    const forget = vi.fn(async () => true)
    vi.stubGlobal('caches', { delete: forget })
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Log in')).toBeTruthy()
    expect(forget).toHaveBeenCalledWith('arciva-shared')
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

  it('forgets the photos of another account', async () => {
    const clear = vi.spyOn(QueryClient.prototype, 'clear')
    await startWith(Response.json({ id: '2', email: 'other@example.com' }))
    expect(await screen.findByText('other@example.com')).toBeTruthy()
    expect(clear).toHaveBeenCalled()
    clear.mockRestore()
  })
})
