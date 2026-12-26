import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import DateTree from '../DateTree'
import { fetchImageHubAssets } from '../../../../shared/api/hub'

vi.mock('../../../../shared/api/hub', () => ({ fetchImageHubAssets: vi.fn() }))
const fetchPage = vi.mocked(fetchImageHubAssets)

const bucket = (year: number, month?: number) => ({
  key: [year, month].join('-'),
  year,
  month,
  label: '',
  asset_count: 3,
})

const show = (onSelect = vi.fn(), selection = {}) => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DateTree selection={selection} onSelect={onSelect} />
    </QueryClientProvider>
  )
  return onSelect
}

it('opens a year with a button, and says which date is chosen', async () => {
  fetchPage.mockImplementation(async ({ year }) => ({
    assets: [],
    total: 0,
    buckets: year ? [bucket(year, 5)] : [bucket(2026), bucket(2025)],
  }))
  const onSelect = show(vi.fn(), { year: 2025 })
  const arrow = await screen.findByRole('button', { name: 'Dates in 2026' })
  expect(arrow).toHaveAttribute('aria-expanded', 'false')
  expect(await screen.findByRole('button', { name: /^2025/ })).toHaveAttribute(
    'aria-current',
    'true'
  )
  fireEvent.click(arrow)
  expect(arrow).toHaveAttribute('aria-expanded', 'true')
  const inside = within(arrow.closest('li')!)
  fireEvent.click(await inside.findByRole('button', { name: /^May/ }))
  expect(onSelect).toHaveBeenCalledWith({ year: 2026, month: 5 })
})

it('offers to try again if the dates could not be loaded', async () => {
  fetchPage.mockRejectedValueOnce(new Error('Offline'))
  show()
  fetchPage.mockResolvedValue({ assets: [], total: 0, buckets: [bucket(2024)] })
  fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('button', { name: /^2024/ })).toBeInTheDocument()
})
