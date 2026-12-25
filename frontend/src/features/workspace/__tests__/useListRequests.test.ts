import { act, renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useListRequests } from '../useListRequests'

function setUp() {
  const requests: { focusNewest: boolean; signal: AbortSignal; answer: () => void }[] = []
  const load = vi.fn(
    (focusNewest: boolean, signal: AbortSignal) =>
      new Promise<void>((answer) => requests.push({ focusNewest, signal, answer }))
  )
  const { result } = renderHook(() => useListRequests(load))
  return { requests, list: result.current }
}

it('has one request at a time, and one more for all that asked meanwhile', async () => {
  const { requests, list } = setUp()
  const done: string[] = []
  await act(async () => {
    void list.refresh().then(() => done.push('first'))
    void list.refresh().then(() => done.push('second'))
    void list.refresh(true).then(() => done.push('third'))
  })
  expect(requests).toHaveLength(1)

  await act(async () => requests[0].answer())
  // The first answer may be older than what the others have changed.
  expect(done).toEqual(['first'])
  expect(requests).toHaveLength(2)
  expect(requests[1].focusNewest).toBe(true)

  await act(async () => requests[1].answer())
  expect(done).toEqual(['first', 'second', 'third'])
  expect(requests).toHaveLength(2)
})

it('ends the request and forgets the next one after leaving', async () => {
  const { requests, list } = setUp()
  await act(async () => {
    void list.refresh()
    void list.refresh()
    list.stop()
  })
  expect(requests[0].signal.aborted).toBe(true)
  await act(async () => requests[0].answer())
  expect(requests).toHaveLength(1)

  // Coming back does not wait for the old one.
  await act(async () => void list.refresh())
  expect(requests).toHaveLength(2)
  expect(requests[1].signal.aborted).toBe(false)
})
