import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { changePhotoKind } from '../../api/photoKind'
import { usePhotoKind } from '../usePhotoKind'

vi.mock('../../api/photoKind', () => ({ changePhotoKind: vi.fn() }))
const change = vi.mocked(changePhotoKind)

it('takes back what a user or the AI said, and lets Arciva find out the rest again', async () => {
  change.mockResolvedValue({
    before: {
      a: { kind: 'document', by: 'model' },
      b: { kind: 'photo', by: 'user' },
      c: { kind: null, by: null },
      d: { kind: 'document', by: 'ai' },
      e: { kind: 'photo', by: 'ai' },
    },
  })
  const notify = vi.fn()
  const pushStep = vi.fn()
  const refresh = vi.fn()
  const { result } = renderHook(() => usePhotoKind({ refresh, notify, pushStep }))
  await result.current(['a', 'b', 'c', 'd', 'e'], 'note')
  expect(notify).toHaveBeenLastCalledWith(
    expect.objectContaining({ message: '5 photos changed to “Note”.' })
  )
  change.mockClear()
  await pushStep.mock.calls[0][0].undo()
  expect(change.mock.calls).toEqual([
    [['a', 'c'], null],
    [['b'], 'photo', 'user'],
    [['d'], 'document', 'ai'],
    [['e'], 'photo', 'ai'],
  ])
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('leaves the reason to the dialog, and no step to undo', async () => {
  change.mockRejectedValue(new Error('No connection.'))
  const notify = vi.fn()
  const pushStep = vi.fn()
  const { result } = renderHook(() => usePhotoKind({ refresh: vi.fn(), notify, pushStep }))
  await expect(result.current(['a'], null)).rejects.toThrow('No connection.')
  expect(notify).not.toHaveBeenCalled()
  expect(pushStep).not.toHaveBeenCalled()
})
