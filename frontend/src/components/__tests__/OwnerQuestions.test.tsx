import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Link } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { useAuth } from '../../features/auth/AuthContext'
import { changeUpdateCheck, fetchOwnerQuestions } from '../../shared/api/settings'
import OwnerQuestions from '../OwnerQuestions'

vi.mock('../../features/auth/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../shared/api/settings', async (original) => ({
  ...(await original<object>()),
  changeUpdateCheck: vi.fn(),
  fetchOwnerQuestions: vi.fn(),
}))

const show = ({ owner = true, updates = true, folders = [] as string[] } = {}) => {
  vi.mocked(useAuth).mockReturnValue({ user: { is_owner: owner } } as ReturnType<typeof useAuth>)
  vi.mocked(fetchOwnerQuestions).mockResolvedValue({ updates, open_folders: folders })
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <Link to="/library">Library</Link>
        <OwnerQuestions />
      </MemoryRouter>
    </QueryClientProvider>
  )
}
/** The questions come after the page, and wait for the next one. */
const goOn = async () => {
  await waitFor(() => expect(fetchOwnerQuestions).toHaveBeenCalled())
  await act(() => new Promise((done) => setTimeout(done, 20)))
  fireEvent.click(screen.getByRole('link', { name: 'Library' }))
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(changeUpdateCheck)
    .mockReset()
    .mockResolvedValue({ enabled: true, version: null, url: null })
  vi.mocked(fetchOwnerQuestions).mockReset()
})

it.each([
  ['Yes, once a day', true],
  ['No', false],
])('takes the answer %s and does not ask again', async (name, enabled) => {
  show()
  await goOn()
  const button = await screen.findByRole('button', { name })
  expect(changeUpdateCheck).not.toHaveBeenCalled()
  vi.mocked(fetchOwnerQuestions).mockResolvedValue({ updates: false, open_folders: [] })
  fireEvent.click(button)
  await waitFor(() => expect(screen.queryByText(/look for new versions/)).toBeNull())
  expect(vi.mocked(changeUpdateCheck).mock.calls[0][0]).toBe(enabled)
})

it('does not push the page down on which it comes (LAY-17, D181)', async () => {
  show()
  await waitFor(() => expect(fetchOwnerQuestions).toHaveBeenCalled())
  await act(() => new Promise((done) => setTimeout(done, 20)))
  expect(screen.queryByRole('status')).toBeNull()
  fireEvent.click(screen.getByRole('link', { name: 'Library' }))
  expect(screen.getByText(/look for new versions/)).toBeInTheDocument()
})

it('sends nothing if the question is closed', async () => {
  show()
  await goOn()
  fireEvent.click(await screen.findByRole('button', { name: 'Ask me later' }))
  expect(screen.queryByText(/look for new versions/)).toBeNull()
  expect(changeUpdateCheck).not.toHaveBeenCalled()
})

it('asks nobody but the owner', () => {
  show({ owner: false })
  expect(fetchOwnerQuestions).not.toHaveBeenCalled()
})

it('names folders that others can open, once', async () => {
  const { unmount } = show({ updates: false, folders: ['D:/Photos'] })
  // At once, as it is about the safety of the photos.
  expect((await screen.findByRole('status')).textContent).toContain('D:/Photos')
  fireEvent.click(screen.getByRole('button', { name: 'Close message' }))
  expect(screen.queryByRole('status')).toBeNull()
  unmount()
  show({ updates: false, folders: ['D:/Photos'] })
  await waitFor(() => expect(fetchOwnerQuestions).toHaveBeenCalledTimes(2))
  await goOn()
  expect(screen.queryByRole('status')).toBeNull()
})
