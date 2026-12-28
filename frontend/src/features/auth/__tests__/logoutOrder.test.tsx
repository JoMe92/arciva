import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AuthProvider, useAuth } from '../AuthContext'

const order = vi.hoisted(() => [] as string[])
vi.mock('../../../shared/offline', async (original) => ({
  ...(await original<object>()),
  forgetAccount: async () => void order.push('the account'),
}))
vi.mock('../../../shared/library', async (original) => ({
  ...(await original<object>()),
  closeLibrary: async () => void order.push('the library'),
}))
vi.mock('../../hub/sharedPhotos', async (original) => ({
  ...(await original<object>()),
  forgetSharedPhotos: async () => void order.push('shared photos'),
}))

afterEach(() => vi.unstubAllGlobals())

// The app for phones can end at any moment, and must not start with this account again.
it('forgets the account first, as soon as the server has answered', async () => {
  vi.stubGlobal('fetch', async (url: string) => {
    if (url.endsWith('/auth/logout')) order.push('the server')
    return url.endsWith('/auth/me')
      ? Response.json({ id: '1', email: 'me@example.com' })
      : new Response(null, { status: 204 })
  })
  const { result } = renderHook(useAuth, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    ),
  })
  await waitFor(() => expect(result.current.user).toBeTruthy())
  order.length = 0
  await act(() => result.current.logout())
  expect(order.slice(0, 4)).toEqual(['the server', 'the account', 'the library', 'shared photos'])
})
