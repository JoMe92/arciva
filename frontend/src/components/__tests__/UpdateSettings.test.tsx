import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import { changeUpdateCheck, checkNow, fetchUpdateCheck } from '../../shared/api/settings'
import UpdateSettings from '../UpdateSettings'

const user = vi.hoisted(() => ({ is_owner: true }))
vi.mock('../../features/auth/AuthContext', () => ({ useAuth: () => ({ user }) }))
vi.mock('../../shared/api/settings', async (original) => ({
  ...(await original<typeof import('../../shared/api/settings')>()),
  fetchUpdateCheck: vi.fn(),
  changeUpdateCheck: vi.fn(),
  checkNow: vi.fn(),
}))

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <UpdateSettings />
    </QueryClientProvider>
  )

beforeEach(() => {
  vi.clearAllMocks()
  user.is_owner = true
  vi.mocked(fetchUpdateCheck).mockResolvedValue({ enabled: false, version: null, url: null })
})

it('is off at first, and names a new version when it is on', async () => {
  const url = 'https://github.com/JoMe92/arciva/releases/tag/v9.0.0'
  vi.mocked(changeUpdateCheck).mockResolvedValue({ enabled: true, version: '9.0.0', url })
  show()
  const button = await screen.findByRole('switch', { name: 'Look for new versions' })
  await vi.waitFor(() => expect(button).toBeEnabled())
  expect(button).not.toBeChecked()
  fireEvent.click(button)
  expect(await screen.findByText(/Version 9.0.0 is available/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'What is new' })).toHaveAttribute('href', url)
})

it('is only for the owner', () => {
  user.is_owner = false
  const { container } = show()
  expect(container).toBeEmptyDOMElement()
  expect(fetchUpdateCheck).not.toHaveBeenCalled()
})

it('checks again on request and distinguishes a missing package from a current installation', async () => {
  vi.mocked(fetchUpdateCheck).mockResolvedValue({
    enabled: true,
    version: null,
    url: null,
    pending: true,
  })
  vi.mocked(checkNow).mockResolvedValue({ enabled: true, version: null, url: null })
  show()
  expect(await screen.findByText('The new package is not ready yet.')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Check now' }))
  expect(await screen.findByText('Arciva is up to date.')).toBeInTheDocument()
  expect(checkNow).toHaveBeenCalledTimes(1)
})
