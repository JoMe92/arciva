import { StrictMode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useHistory } from '../useHistory'

const step = (description: string) => ({ description, undo: vi.fn(), redo: vi.fn() })

it('takes back one step per call and says which, also if calls come fast', () => {
  const { result } = renderHook(() => useHistory<void>(), { wrapper: StrictMode })
  const [first, second] = [step('first'), step('second')]
  const undone: string[] = []
  act(() => {
    result.current.push(first)
    result.current.push(second)
  })
  act(() => {
    result.current.undo((item) => undone.push(item.description))
    result.current.undo((item) => undone.push(item.description))
    result.current.undo((item) => undone.push(item.description))
  })
  expect(undone).toEqual(['second', 'first'])
  expect(first.undo).toHaveBeenCalledOnce()
  expect(second.undo).toHaveBeenCalledOnce()
  expect(result.current.canUndo).toBe(false)

  act(() => result.current.redo())
  expect(first.redo).toHaveBeenCalledOnce()
  expect(result.current.last).toBe(first)
  act(() => result.current.push(step('third')))
  expect(result.current.canRedo).toBe(false)
})

it('drops a refused step on either side while keeping neighbouring work', () => {
  const { result } = renderHook(() => useHistory<void>(), { wrapper: StrictMode })
  const [first, second, third] = [step('first'), step('second'), step('third')]
  act(() => {
    result.current.push(first)
    result.current.push(second)
    result.current.push(third)
    result.current.undo()
    result.current.discard(third)
    result.current.discard(second)
  })
  expect(result.current.last).toBe(first)
  expect(result.current.canRedo).toBe(false)
})
