import React from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useTurnPhotos } from '../useTurnPhotos'
import { turnPhotos, type AssetListItem } from '../../../shared/api/assets'

vi.mock('../../../shared/api/assets', () => ({ turnPhotos: vi.fn() }))

const item = (id: string) => ({ id, status: 'READY' }) as AssetListItem

function setup(saveEdits = vi.fn().mockResolvedValue(true)) {
  const spies = { saveEdits, onTurned: vi.fn(), notify: vi.fn(), pushStep: vi.fn() }
  const { result } = renderHook(() => useTurnPhotos({ projectId: 'p1', ...spies }), {
    wrapper: ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
    ),
  })
  return { ...spies, ...result.current }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(turnPhotos).mockImplementation(async (_, ids) => ids.map(item))
})

it('turns a selection in small batches and undoes it', async () => {
  const { turn, notify, pushStep, onTurned } = setup()
  const ids = Array.from({ length: 10 }, (_, index) => `a${index}`)
  act(() => turn(ids, 1))
  await waitFor(() =>
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ step: expect.anything() }))
  )
  expect(notify.mock.lastCall![0].message).toBe('10 photos turned.')
  expect(vi.mocked(turnPhotos).mock.calls.map((call) => call[1].length)).toEqual([8, 2])
  expect(onTurned).toHaveBeenCalledTimes(2)

  act(() => pushStep.mock.lastCall![0].undo())
  await waitFor(() => expect(turnPhotos).toHaveBeenCalledTimes(4))
  expect(vi.mocked(turnPhotos).mock.lastCall![2]).toBe(3)
  await waitFor(() =>
    expect(notify).toHaveBeenLastCalledWith({ message: '10 photos turned back.' })
  )
})

it('says how many photos could not be turned and undoes only the others', async () => {
  vi.mocked(turnPhotos).mockImplementation(async (_, ids) => ids.slice(1).map(item))
  const { turn, notify, pushStep } = setup()
  act(() => turn(['a', 'b'], 3))
  await waitFor(() => expect(notify).toHaveBeenCalled())
  expect(notify.mock.lastCall![0].message).toBe('1 photo could not be turned.')
  act(() => pushStep.mock.lastCall![0].undo())
  await waitFor(() => expect(turnPhotos).toHaveBeenLastCalledWith('p1', ['b'], 1))
})

it('does not turn photos with edits that are not saved', async () => {
  const { turn, notify } = setup(vi.fn().mockResolvedValue(false))
  act(() => turn(['a'], 1))
  await waitFor(() => expect(notify).toHaveBeenCalled())
  expect(notify.mock.lastCall![0].message).toContain('could not be saved')
  expect(turnPhotos).not.toHaveBeenCalled()
})

it('changes edits only after the turns that were asked for before', async () => {
  const { turn, inOrder, notify } = setup()
  const order: string[] = []
  vi.mocked(turnPhotos).mockImplementation(async (_, ids, quarters) => {
    order.push(`turn ${quarters}`)
    return ids.map(item)
  })
  act(() => inOrder(() => void order.push('at once')))
  expect(order).toEqual(['at once'])
  act(() => {
    turn(['a', 'b'], 1)
    turn(['a', 'b'], 3)
    inOrder(() => void order.push('edits'))
  })
  await waitFor(() => expect(order).toContain('edits'))
  expect(order).toEqual(['at once', 'turn 1', 'turn 3', 'edits'])
  await waitFor(() => expect(notify).toHaveBeenCalledTimes(2))
  act(() => inOrder(() => void order.push('idle again')))
  expect(order).toContain('idle again')
})
