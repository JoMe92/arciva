import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  chooseDatabasePlace,
  fetchDatabasePlace,
  type DatabasePlace,
} from '../../shared/api/databasePlace'
import DatabaseSettings from '../DatabaseSettings'

const user = vi.hoisted(() => ({ is_owner: true }))
vi.mock('../../features/auth/AuthContext', () => ({ useAuth: () => ({ user }) }))
vi.mock('../../shared/api/databasePlace', () => ({
  fetchDatabasePlace: vi.fn(),
  chooseDatabasePlace: vi.fn(),
}))

const HERE: DatabasePlace = {
  available: true,
  folder: '/photos/db',
  next_folder: null,
  problem: null,
}
const show = () =>
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <DatabaseSettings />
    </QueryClientProvider>
  )
const enter = async (folder: string) => {
  fireEvent.change(await screen.findByRole('textbox', { name: /New folder/ }), {
    target: { value: folder },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Move at the next start' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  user.is_owner = true
  vi.mocked(fetchDatabasePlace).mockResolvedValue(HERE)
})

it('notes another folder for the next start, and forgets it again', async () => {
  vi.mocked(chooseDatabasePlace).mockResolvedValueOnce({ ...HERE, next_folder: '/ssd/arciva' })
  vi.mocked(chooseDatabasePlace).mockResolvedValueOnce(HERE)
  show()
  expect(await screen.findByText('/photos/db')).toBeInTheDocument()
  await enter(' /ssd/arciva ')
  expect(await screen.findByText('/ssd/arciva')).toBeInTheDocument()
  expect(vi.mocked(chooseDatabasePlace).mock.calls[0][0]).toBe('/ssd/arciva')
  expect(screen.getByRole('status')).toHaveTextContent('start it again')

  fireEvent.click(screen.getByRole('button', { name: 'Do not move it' }))
  expect(await screen.findByRole('textbox')).toHaveValue('')
  expect(vi.mocked(chooseDatabasePlace).mock.calls[1][0]).toBeNull()
})

it('says why a folder does not work and keeps what was entered', async () => {
  vi.mocked(chooseDatabasePlace).mockRejectedValue(new Error('It is on a network drive.'))
  show()
  await enter('/nas')
  expect(await screen.findByRole('alert')).toHaveTextContent('network drive')
  expect(screen.getByRole('textbox')).toHaveValue('/nas')
})

it('says why the last start did not move it', async () => {
  vi.mocked(fetchDatabasePlace).mockResolvedValue({ ...HERE, problem: 'No space.' })
  show()
  expect(await screen.findByRole('status')).toHaveTextContent('was not moved: No space.')
})

it('is not there on a server', async () => {
  vi.mocked(fetchDatabasePlace).mockResolvedValue({ ...HERE, available: false, folder: null })
  const { container } = show()
  await waitFor(() => expect(fetchDatabasePlace).toHaveBeenCalled())
  expect(container).toBeEmptyDOMElement()
})

it('does not even ask for others than the owner', () => {
  user.is_owner = false
  const { container } = show()
  expect(container).toBeEmptyDOMElement()
  expect(fetchDatabasePlace).not.toHaveBeenCalled()
})
