import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { request } from '../../../shared/api/request'
import { AuthProvider, useAuth } from '../AuthContext'

const alert = vi.fn()

function Page() {
  const { user, logout } = useAuth()
  return user ? (
    <>
      <p>{user.email}</p>
      <button onClick={() => void request('/v1/projects', { method: 'POST' }).catch(() => {})}>
        Save
      </button>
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

  it.each(['Save', 'Log out'])('leads to the log in page after "%s"', async (name) => {
    await show()
    fireEvent.click(screen.getByRole('button', { name }))
    expect(await screen.findByText('Log in')).toBeTruthy()
    expect(alert).not.toHaveBeenCalled()
  })
})
