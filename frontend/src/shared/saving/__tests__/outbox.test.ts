import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ saveManyEdits: vi.fn(), updateAssetInteractions: vi.fn() }))
vi.mock('../../api/assets', () => api)

const failure = (status?: number) =>
  Object.assign(new Error(status ? 'Refused' : 'Failed to fetch'), { status })
const load = async () => {
  // As after a reload of the page.
  vi.resetModules()
  return import('../outbox')
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  api.saveManyEdits.mockReset().mockResolvedValue({ items: [], refused: [] })
  api.updateAssetInteractions.mockReset().mockResolvedValue({ items: [] })
})
afterEach(() => vi.useRealTimers())

describe('outbox', () => {
  it('saves the edits of many photos with one request', async () => {
    const box = await load()
    box.openOutbox('u')
    box.queueEdits('p', { a: { grain: 1 }, b: { grain: 2 } })
    box.queueEdits('p', { a: { grain: 3 } })
    expect(box.outboxState().waiting).toBe(2)
    expect(await box.sendNow()).toBe(true)
    expect(api.saveManyEdits).toHaveBeenCalledOnce()
    expect(api.saveManyEdits.mock.lastCall![1]).toMatchObject([
      { assetId: 'a', adjustments: { grain: 3 } },
      { assetId: 'b', adjustments: { grain: 2 } },
    ])
    expect(box.outboxState()).toMatchObject({ waiting: 0, sending: false, problem: null })
    expect(localStorage).toHaveLength(0)
  })

  it('keeps changes over a reload and sends them with their age', async () => {
    const before = await load()
    before.openOutbox('u')
    before.queueEdits('p', { a: { grain: 1 } })
    await vi.advanceTimersByTimeAsync(300)

    const after = await load()
    after.openOutbox('other')
    expect(after.waitingEdits('p', 'a')).toBeNull()
    after.openOutbox('u')
    expect(after.waitingEdits('p', 'a')).toEqual({ grain: 1 })
    await vi.advanceTimersByTimeAsync(0)
    expect(api.saveManyEdits.mock.lastCall![1][0].ageSeconds).toBeCloseTo(0.3)
    expect(localStorage).toHaveLength(0)
  })

  it('tries again by itself while the server cannot be reached', async () => {
    const box = await load()
    box.openOutbox('u')
    api.updateAssetInteractions.mockRejectedValueOnce(failure()).mockRejectedValueOnce(failure(503))
    box.queueMarks('p', ['a'], { rating: 4 })
    await vi.advanceTimersByTimeAsync(0)
    expect(box.outboxState()).toMatchObject({ waiting: 1, problem: 'offline' })
    expect(box.waitingMarks('p', 'a')).toEqual({ rating: 4 })
    await vi.advanceTimersByTimeAsync(2000)
    expect(box.outboxState().problem).toBe('server')
    await vi.advanceTimersByTimeAsync(5000)
    expect(box.outboxState()).toMatchObject({ waiting: 0, problem: null })
  })

  it('keeps a change that was made while the earlier one was on its way', async () => {
    const box = await load()
    box.openOutbox('u')
    let answer = (_: unknown) => {}
    api.saveManyEdits.mockImplementationOnce(() => new Promise((done) => (answer = done)))
    box.queueEdits('p', { a: { grain: 1 } })
    const sent = box.sendNow()
    box.queueEdits('p', { a: { grain: 2 } })
    answer({ items: [], refused: [] })
    await sent
    expect(api.saveManyEdits.mock.lastCall![1][0].adjustments).toEqual({ grain: 2 })
    expect(box.outboxState().waiting).toBe(0)
  })

  it('separates the photo the server refuses from the others', async () => {
    const box = await load()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const events: unknown[] = []
    box.onOutboxEvent((event) => events.push(event))
    box.openOutbox('u')
    api.saveManyEdits.mockImplementation(async (_: string, items: { assetId: string }[]) => {
      if (items.some(({ assetId }) => assetId === 'bad')) throw failure(422)
      return { items: [], refused: [] }
    })
    box.queueEdits('p', { a: {}, bad: {}, b: {} })
    expect(await box.sendNow()).toBe(true)
    expect(events).toEqual([
      { type: 'refused', projectId: 'p', assetIds: ['bad'], reason: 'Refused' },
    ])
  })

  it('never keeps a photo picked and rejected', async () => {
    const box = await load()
    api.updateAssetInteractions.mockRejectedValue(failure())
    box.openOutbox('u')
    box.queueMarks('p', ['a'], { picked: true })
    box.queueMarks('p', ['a'], { rejected: true })
    expect(box.waitingMarks('p', 'a')).toEqual({ picked: false, rejected: true })
  })
})
