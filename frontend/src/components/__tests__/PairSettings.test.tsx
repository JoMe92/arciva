import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { expect, it, vi } from 'vitest'
import { changePairSettings } from '../../shared/api/settings'
import PairSettings from '../PairSettings'

vi.mock('../../shared/api/settings', () => ({
  PAIR_SETTINGS_KEY: ['pair-settings'],
  fetchPairSettings: vi.fn(async () => ({ stack_pairs: false })),
  changePairSettings: vi.fn(async (settings) => settings),
}))

it('stacks pairs everywhere and loads the library again', async () => {
  const client = new QueryClient()
  client.setQueryData(['imagehub-assets', { mode: 'all' }], {})
  render(
    <QueryClientProvider client={client}>
      <PairSettings />
    </QueryClientProvider>
  )
  const toggle = screen.getByRole('switch', { name: 'Stack RAW and JPEG pairs' })
  await waitFor(() => expect(toggle).toBeEnabled())
  fireEvent.click(toggle)
  await waitFor(() => expect(toggle).toBeChecked())
  expect(changePairSettings).toHaveBeenCalledWith({ stack_pairs: true })
  await waitFor(() =>
    expect(client.getQueryState(['imagehub-assets', { mode: 'all' }])?.isInvalidated).toBe(true)
  )
})
