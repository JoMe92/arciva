import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { changePhotoSource } from '../../api/photoSource'
import { usePhotoSource } from '../usePhotoSource'

vi.mock('../../api/photoSource', () => ({ changePhotoSource: vi.fn() }))
const change = vi.mocked(changePhotoSource)

it('gives each photo back what it had before', async () => {
  change.mockResolvedValue({ before: { a: null, b: 'phone', c: null, d: 'unknown' } })
  const notify = vi.fn()
  const pushStep = vi.fn()
  const refresh = vi.fn()
  const { result } = renderHook(() => usePhotoSource({ refresh, notify, pushStep }))
  await result.current(['a', 'b', 'c', 'd'], 'phone')
  expect(change).toHaveBeenLastCalledWith(['a', 'b', 'c', 'd'], 'phone')
  expect(notify).toHaveBeenLastCalledWith(
    expect.objectContaining({ message: '4 photos marked as from the phone.' })
  )
  change.mockClear()
  await pushStep.mock.calls[0][0].undo()
  expect(change.mock.calls).toEqual([
    [['a', 'c'], null],
    [['b'], 'phone'],
    [['d'], 'unknown'],
  ])
  expect(refresh).toHaveBeenCalledTimes(2)
})

it('says why nothing changed, and leaves no step to undo', async () => {
  change.mockRejectedValue(new Error('No connection.'))
  const notify = vi.fn()
  const pushStep = vi.fn()
  const { result } = renderHook(() => usePhotoSource({ refresh: vi.fn(), notify, pushStep }))
  await result.current(['a'], 'not-phone')
  expect(notify).toHaveBeenLastCalledWith({
    message: 'The photos could not be changed. No connection.',
    failed: true,
  })
  expect(pushStep).not.toHaveBeenCalled()
})
