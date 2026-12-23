import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { findTurns } from '../../../shared/api/hub'
import { useTurnPhotos } from '../useTurnPhotos'

vi.mock('../../../shared/api/hub', () => ({ findTurns: vi.fn() }))

const turnBatch = vi.fn<(ids: string[], quarters: 1 | 2 | 3) => Promise<string[]>>()

function setup(saveEdits = vi.fn().mockResolvedValue(true)) {
  const spies = { saveEdits, onFinished: vi.fn(), notify: vi.fn(), pushStep: vi.fn() }
  const { result } = renderHook(() => useTurnPhotos({ turnBatch, ...spies }))
  return { ...spies, ...result.current }
}

beforeEach(() => {
  vi.clearAllMocks()
  turnBatch.mockImplementation(async (ids) => ids)
})

it('turns a selection in small batches and undoes it', async () => {
  const { turn, notify, pushStep, onFinished } = setup()
  const ids = Array.from({ length: 10 }, (_, index) => `a${index}`)
  act(() => turn(ids, 1))
  await waitFor(() =>
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ step: expect.anything() }))
  )
  expect(notify.mock.lastCall![0].message).toBe('10 photos turned.')
  expect(turnBatch.mock.calls.map((call) => call[0].length)).toEqual([8, 2])
  expect(onFinished).toHaveBeenCalledTimes(1)

  act(() => pushStep.mock.lastCall![0].undo())
  await waitFor(() => expect(turnBatch).toHaveBeenCalledTimes(4))
  expect(turnBatch.mock.lastCall![1]).toBe(3)
  await waitFor(() =>
    expect(notify).toHaveBeenLastCalledWith({ message: '10 photos turned back.' })
  )
})

it('says how many photos could not be turned and undoes only the others', async () => {
  turnBatch.mockImplementation(async (ids) => ids.slice(1))
  const { turn, notify, pushStep } = setup()
  act(() => turn(['a', 'b'], 3))
  await waitFor(() => expect(notify).toHaveBeenCalled())
  expect(notify.mock.lastCall![0].message).toBe('1 photo could not be turned.')
  act(() => pushStep.mock.lastCall![0].undo())
  await waitFor(() => expect(turnBatch).toHaveBeenLastCalledWith(['b'], 1))
})

it('does not turn photos with edits that are not saved', async () => {
  const { turn, notify } = setup(vi.fn().mockResolvedValue(false))
  act(() => turn(['a'], 1))
  await waitFor(() => expect(notify).toHaveBeenCalled())
  expect(notify.mock.lastCall![0].message).toContain('could not be saved')
  expect(turnBatch).not.toHaveBeenCalled()
})

it('changes edits only after the turns that were asked for before', async () => {
  const { turn, inOrder, notify } = setup()
  const order: string[] = []
  turnBatch.mockImplementation(async (ids, quarters) => {
    order.push(`turn ${quarters}`)
    return ids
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

it('turns only photos that are not upright, each its own way, as one step', async () => {
  vi.mocked(findTurns)
    .mockResolvedValueOnce([
      { asset_id: 'a', quarters: 1 },
      { asset_id: 'd', quarters: 3 },
    ])
    .mockResolvedValueOnce([{ asset_id: 'e', quarters: 1 }])
  const { turnUpright, notify, pushStep } = setup()
  // The first photo has two files.
  act(() => turnUpright([['a', 'b'], ['c'], ['d'], ['e']]))
  await waitFor(() =>
    expect(notify).toHaveBeenLastCalledWith(
      expect.objectContaining({ message: '3 photos turned.' })
    )
  )
  expect(vi.mocked(findTurns).mock.calls).toEqual([[['a', 'b', 'c', 'd']], [['e']]])
  expect(turnBatch.mock.calls).toEqual([
    [['a', 'e'], 1],
    [['d'], 3],
  ])
  expect(pushStep).toHaveBeenCalledTimes(1)

  turnBatch.mockClear()
  act(() => pushStep.mock.lastCall![0].undo())
  await waitFor(() => expect(turnBatch).toHaveBeenCalledTimes(2))
  expect(turnBatch.mock.calls).toEqual([
    [['a', 'e'], 3],
    [['d'], 1],
  ])
  act(() => pushStep.mock.lastCall![0].redo())
  await waitFor(() => expect(turnBatch).toHaveBeenLastCalledWith(['d'], 3))
})

it('says so when all photos are upright or cannot be checked', async () => {
  vi.mocked(findTurns).mockResolvedValueOnce([])
  const { turnUpright, notify, pushStep } = setup()
  act(() => turnUpright([['a']]))
  await waitFor(() =>
    expect(notify.mock.lastCall![0].message).toBe('No photo was found that needs to be turned.')
  )
  vi.mocked(findTurns).mockRejectedValueOnce(new Error('No model.'))
  act(() => turnUpright([['a']]))
  await waitFor(() =>
    expect(notify.mock.lastCall![0].message).toBe('The photos could not be checked. No model.')
  )
  expect(turnBatch).not.toHaveBeenCalled()
  expect(pushStep).not.toHaveBeenCalled()
})
