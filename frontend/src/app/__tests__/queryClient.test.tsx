import { onlineManager, QueryClientProvider, useMutation } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { createQueryClient } from '../queryClient'

afterEach(() => {
  onlineManager.setOnline(true)
  vi.unstubAllGlobals()
})

it('says that a change failed without a connection, instead of waiting for one', async () => {
  const send = vi.fn().mockRejectedValue(new Error('No connection'))
  function Page() {
    const save = useMutation({ mutationFn: send })
    return (
      <button onClick={() => save.mutate()}>
        {save.error?.message ?? (save.isPending ? 'Saving…' : 'Save')}
      </button>
    )
  }
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Page />
    </QueryClientProvider>
  )
  onlineManager.setOnline(false)
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('button', { name: 'No connection' })).toBeInTheDocument()
  expect(send).toHaveBeenCalledOnce()
})

const askWithoutNetwork = () => {
  const queryFn = vi.fn(async () => 'answer')
  onlineManager.setOnline(false)
  const client = createQueryClient()
  void client.fetchQuery({ queryKey: ['a'], queryFn })
  return { client, queryFn }
}

it('asks the app for phones also without a network, as it answers itself', async () => {
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
  const { client, queryFn } = askWithoutNetwork()
  await vi.waitFor(() => expect(client.getQueryData(['a'])).toBe('answer'))
  expect(queryFn).toHaveBeenCalledOnce()
})

it('waits for the network in a browser', () => {
  const { client, queryFn } = askWithoutNetwork()
  expect(queryFn).not.toHaveBeenCalled()
  expect(client.getQueryState(['a'])!.fetchStatus).toBe('paused')
})
