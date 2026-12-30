import { configure, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { file, openSmallProject } from './smallProject'

vi.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'user' }, logout: vi.fn() }),
}))
vi.mock('../worker/client', async (original) => ({
  ...(await original<object>()),
  warmUpRenderer: vi.fn(),
}))

configure({ asyncUtilTimeout: 20_000 })
vi.setConfig({ testTimeout: 60_000 })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('counts the files of the project like its card, without those that were not uploaded', async () => {
  const left = { ...file('left'), status: 'UPLOADING', metadata_warnings: ['NOT_UPLOADED'] }
  await openSmallProject([file('one'), file('two'), left as ReturnType<typeof file>])
  await waitFor(() => expect(screen.getByText('Files').nextElementSibling).toHaveTextContent(/^2$/))
})

it.each([false, true])(
  'says above the photos how many were not uploaded, phone: %s',
  async (phone) => {
    const left = { ...file('left'), status: 'UPLOADING', metadata_warnings: ['NOT_UPLOADED'] }
    const photos = [file('one'), file('two'), left as ReturnType<typeof file>]
    await openSmallProject(photos, { phone, found: /^2 photos, 1 not uploaded$/ })
    if (!phone) expect(screen.getByRole('button', { name: /^2024/ })).toHaveTextContent(/2$/)
  }
)

it.each([false, true])(
  'counts hidden rejects and shows them on request, phone: %s',
  async (phone) => {
    const photos = Array.from({ length: 41 }, (_, i) => ({
      ...file('photo-' + i),
      rejected: i < 4,
    }))
    await openSmallProject(photos, { phone, found: /^37 photos/ })
    fireEvent.click(await screen.findByRole('button', { name: '4 rejected hidden. Show' }))
    expect(await screen.findByText(/41 of 41 photos/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '4 rejected hidden. Show' })).toBeNull()
  }
)
