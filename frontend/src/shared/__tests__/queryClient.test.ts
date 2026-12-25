import { onlineManager } from '@tanstack/react-query'
import { afterEach, expect, it, vi } from 'vitest'
import { createQueryClient } from '../queryClient'

afterEach(() => {
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
})

const ask = () => {
  const queryFn = vi.fn(async () => 'answer')
  onlineManager.setOnline(false)
  const client = createQueryClient()
  void client.fetchQuery({ queryKey: ['a'], queryFn })
  return { client, queryFn }
}

it('asks the app for phones also without a network, as it answers itself', async () => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  const { client, queryFn } = ask()
  await vi.waitFor(() => expect(client.getQueryData(['a'])).toBe('answer'))
  expect(queryFn).toHaveBeenCalledOnce()
})

it('waits for the network in a browser', () => {
  const { client, queryFn } = ask()
  expect(queryFn).not.toHaveBeenCalled()
  expect(client.getQueryState(['a'])!.fetchStatus).toBe('paused')
})
