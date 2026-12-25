import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { request } from '../../../shared/api/request'
import { exportSelectedPhotos } from '../../../shared/api/exports'
import { initDirectUpload } from '../../../shared/api/uploads'
import { putUnsent, setDraft, useDraft, useUnsent } from '../../agent/agentStore'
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
      {Object.entries(ACTIONS).map(([name, act]) => (
        <button key={name} onClick={() => void act().catch(() => {})}>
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

  it('leaves no requests to the assistant behind after "Log out"', async () => {
    const problem = 'No connection'
    putUnsent({ id: 'r1', text: 'My wedding', context: {}, pictures: [], problem })
    setDraft('Another secret')
    await show()
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByText('Log in')).toBeTruthy()
    const left = renderHook(() => [useDraft(), useUnsent()]).result
    await waitFor(() => expect(left.current).toEqual(['', []]))
  })
})
