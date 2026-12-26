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
// The whole page takes its time on a busy computer.
configure({ asyncUtilTimeout: 20_000 })
vi.setConfig({ testTimeout: 90_000 })

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const badges = () => screen.queryAllByRole('img', { name: 'AI suggests to delete it' })

it('marks a photo that could go, until the user rates it', async () => {
  await openSmallProject([{ ...file('old'), ai_discard: true } as never, file('good')])
  await waitFor(() => expect(badges().length).toBeGreaterThan(0))
  fireEvent.keyDown(window, { key: '3' })
  await waitFor(() => expect(badges()).toEqual([]))
})
