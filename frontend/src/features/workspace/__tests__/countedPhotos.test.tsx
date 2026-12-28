import { configure, screen, waitFor } from '@testing-library/react'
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
