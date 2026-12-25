import type { ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { searchByMeaning } from '../../../shared/api/ai'
import { useMeaningSearch } from '../useMeaningSearch'

vi.mock('../../../shared/api/ai', () => ({ searchByMeaning: vi.fn() }))
vi.mock('../useAi', () => ({ useAi: () => ({ data: { can_search: true } }) }))

const request = vi.mocked(searchByMeaning)
const answer = { photos: ['one'], missed: 0, more: 0, conditions: [], problem: null }

const refusal = (message: string, status: number) => Object.assign(new Error(message), { status })

function ask() {
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useMeaningSearch('woman on a cliff'), { wrapper })
  act(() => result.current.ask())
  return result
}

beforeEach(() => {
  request.mockReset()
})
afterEach(() => focusManager.setFocused(undefined))

it('asks again once somebody returns from another app', async () => {
  request.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(answer)
  focusManager.setFocused(false)
  const search = ask()
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(request).toHaveBeenCalledTimes(1)
  expect(search.current.pending).toBe(true)
  expect(search.current.error).toBeNull()

  act(() => focusManager.setFocused(true))
  await waitFor(() => expect(search.current.photos).toEqual(['one']))
  expect(request).toHaveBeenCalledTimes(2)
})

it('asks again when a proxy did not want to wait any longer', async () => {
  request.mockRejectedValueOnce(refusal('Timeout', 504)).mockResolvedValue(answer)
  const search = ask()
  await waitFor(() => expect(search.current.photos).toEqual(['one']))
  expect(request).toHaveBeenCalledTimes(2)
})

it('shows what the server says at once', async () => {
  request.mockRejectedValue(refusal('The limit is reached.', 503))
  const search = ask()
  await waitFor(() => expect(search.current.error).toMatch(/limit is reached/))
  expect(request).toHaveBeenCalledTimes(1)
})
