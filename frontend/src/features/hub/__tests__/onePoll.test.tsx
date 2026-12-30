import { act, render } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getAi } from '../../../shared/api/ai'
import { fetchLibraryChanges, type LibraryChanges } from '../../../shared/api/hub'
import { fetchProcessingState, PROCESSING_KEY } from '../../../shared/api/processing'
import { AI_KEY } from '../../ai/useAi'
import ImportStatus from '../components/ImportStatus'
import { LibraryUpdates } from '../libraryUpdates'

vi.mock('../../../shared/api/hub', () => ({ fetchLibraryChanges: vi.fn() }))
vi.mock('../../../shared/api/ai', () => ({ getAi: vi.fn() }))
vi.mock('../../../shared/api/processing', async () => ({
  ...(await vi.importActual('../../../shared/api/processing')),
  fetchProcessingState: vi.fn(),
}))

const importing = { running: true, waiting: 3, uploading: 0, originals: 'connected' as const }
const ai = { enabled: true, problem: null, waiting: 5 } as Awaited<ReturnType<typeof getAi>>

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

it('learns with one question how far the import and the assistant are', async () => {
  vi.mocked(fetchProcessingState).mockResolvedValue(importing)
  vi.mocked(getAi).mockResolvedValue(ai)
  vi.mocked(fetchLibraryChanges).mockResolvedValue({
    until: 'a',
    complete: true,
    ids: [],
    processing: 2,
    developing: 0,
    import_state: { ...importing, waiting: 2 },
    ai: { ...ai, waiting: 4 },
  } as LibraryChanges)
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <LibraryUpdates />
      <ImportStatus />
    </QueryClientProvider>
  )
  await act(() => vi.advanceTimersByTimeAsync(60_000))
  expect(client.getQueryData(PROCESSING_KEY)).toMatchObject({ waiting: 2 })
  expect(client.getQueryData(AI_KEY)).toMatchObject({ waiting: 4 })
  expect(vi.mocked(fetchLibraryChanges).mock.calls.length).toBeGreaterThan(15)
  // Only for the first look, as they come with the changes afterwards.
  expect(fetchProcessingState).toHaveBeenCalledTimes(1)
  expect(getAi).toHaveBeenCalledTimes(1)
})

it('keeps the selected chat program when an older library reply arrives', async () => {
  const client = new QueryClient()
  const selected = { ...ai, program_id: 'codex' as const, company: 'OpenAI' }
  client.setQueryData(AI_KEY, selected)
  vi.mocked(getAi).mockResolvedValue(selected)
  vi.mocked(fetchLibraryChanges).mockResolvedValue({
    until: 'b',
    complete: true,
    ids: [],
    processing: 2,
    developing: 0,
    import_state: importing,
    ai: { ...ai, program_id: 'claude', company: 'Anthropic' },
  } as LibraryChanges)
  render(
    <QueryClientProvider client={client}>
      <LibraryUpdates />
    </QueryClientProvider>
  )
  await act(() => vi.advanceTimersByTimeAsync(5000))
  expect(fetchLibraryChanges).toHaveBeenCalled()
  expect(client.getQueryData(AI_KEY)).toMatchObject(selected)
})
