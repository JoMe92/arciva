import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Entry } from '../outbox'

const api = vi.hoisted(() => ({ saveManyEdits: vi.fn(), updateAssetInteractions: vi.fn() }))
vi.mock('../../api/assets', () => api)
const sendDeviceChanges = vi.hoisted(() => vi.fn())
vi.mock('../../api/deviceChanges', () => ({ sendDeviceChanges, MAX_CHANGES: 200 }))

const failure = (status?: number) =>
  Object.assign(new Error(status ? 'Refused' : 'Failed to fetch'), { status })
const manyEdits = (count: number) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => ['photo-' + i, { grain: i }]))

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
  sendDeviceChanges.mockReset().mockResolvedValue([])
})
afterEach(() => vi.useRealTimers())

describe('outbox', () => {
  it('keeps marks and edits separate across projects, replacements and partial delivery', async () => {
    const box = await load()
    await box.openOutbox('u')
    api.updateAssetInteractions.mockRejectedValueOnce(failure())
    box.queueMarks('p', ['a'], { rating: 1 })
    expect(await box.sendNow()).toBe(false)
    expect(box.waitingMarks('other', 'a')).toBeNull()
    expect(box.waitingEdits('p', 'a')).toBeNull()

    box.queueEdits('p', { a: { grain: 3 } })
    box.queueEdits('p', { a: {} })
    box.queueMarks('p', ['a'], { rating: 4 })
    expect(box.waitingMarks('p', 'a')).toEqual({ rating: 4 })
    expect(box.waitingEdits('p', 'a')).toEqual({})
    expect(box.waitingEdits('other', 'a')).toBeNull()
    box.queueMarks('q', ['a'], { rating: 1 })
    box.queueMarks('q', ['a'], { rating: 2 })
    box.queueEdits('q', { a: { grain: 5 } })
    expect(box.waitingEdits('q', 'a')).toEqual({ grain: 5 })
    expect(box.waitingEdits('p', 'a')).toEqual({})
    expect(box.waitingMarks('q', 'a')).toEqual({ rating: 2 })
    expect(box.waitingMarks('p', 'a')).toEqual({ rating: 4 })
    expect(box.projectsWithChanges()).toEqual(new Set(['p', 'q']))
    expect(box.outboxState().waiting).toBe(1)

    api.updateAssetInteractions
      .mockResolvedValueOnce({ items: [] })
      .mockRejectedValueOnce(failure())
    expect(await box.sendNow()).toBe(false)
    expect(box.waitingEdits('p', 'a')).toBeNull()
    expect(box.waitingMarks('p', 'a')).toBeNull()
    expect(box.hasWaitingMarks('p')).toBe(false)
    expect(box.waitingMarks('q', 'a')).toEqual({ rating: 2 })
    expect(box.outboxState().waiting).toBe(1)
    expect(await box.sendNow()).toBe(true)
    expect(box.outboxState().waiting).toBe(0)
    expect(box.waitingMarks('q', 'a')).toBeNull()
  })

  it('moves pending work to an existing photo and clears it on account switch', async () => {
    const box = await load()
    await box.openOutbox('u')
    api.updateAssetInteractions.mockRejectedValue(failure())
    box.queueMarks('p', ['phone'], { rating: 5 })
    await box.sendNow()
    box.queueEdits('p', { phone: { grain: 3 }, server: { grain: 1 } })
    box.renamePhoto('phone', 'server')
    expect(box.waitingEdits('p', 'phone')).toBeNull()
    expect(box.waitingMarks('p', 'phone')).toBeNull()
    expect(box.waitingEdits('p', 'server')).toEqual({ grain: 3 })
    expect(box.waitingMarks('p', 'server')).toEqual({ rating: 5 })
    expect(box.outboxState().waiting).toBe(1)

    await box.openOutbox('other')
    expect(box.waitingEdits('p', 'server')).toBeNull()
    expect(box.waitingMarks('p', 'server')).toBeNull()
    expect(box.outboxState().waiting).toBe(0)
  })

  it('only warns on close while the device cannot keep a waiting change', async () => {
    const box = await load()
    box.openOutbox('u')
    const canClose = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    box.queueEdits('p', { a: { grain: 1 } })
    expect(canClose()).toBe(true)
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Full', 'QuotaExceededError')
    })
    box.queueEdits('p', { a: { grain: 2 } })
    write.mockRestore()
    expect(canClose()).toBe(false)
    expect(box.waitingEdits('p', 'a')).toEqual({ grain: 2 })
    expect(await box.sendNow()).toBe(true)
    expect(canClose()).toBe(true)
  })

  it('waits for the last local write when switching even if the server is off', async () => {
    const box = await load()
    let finish!: () => void
    const save = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)))
    await box.openOutbox('u', { open: async () => [], save })
    box.queueEdits('p', { a: { grain: 3 } })
    const done = vi.fn()
    const switching = box.keepBeforeSwitch().then(done)
    await vi.advanceTimersByTimeAsync(0)
    expect(save).toHaveBeenCalledOnce()
    expect(done).not.toHaveBeenCalled()
    finish()
    await switching
    expect(done).toHaveBeenCalledOnce()
    expect(api.saveManyEdits).not.toHaveBeenCalled()
    await box.openOutbox(null)
  })

  it('keeps unsaved edits open if the phone is full and lets the user retry', async () => {
    const box = await load()
    await box.openOutbox('u')
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    try {
      box.queueEdits('p', { a: { grain: 3 } })
      await expect(box.keepBeforeSwitch()).rejects.toThrow('Could not save')
      expect(box.waitingEdits('p', 'a')).toEqual({ grain: 3 })
    } finally {
      write.mockRestore()
    }
    await box.keepBeforeSwitch()
    expect(localStorage).toHaveLength(1)
    await box.openOutbox(null)
  })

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

  it('checks each recipe once while draining several requests to an older server', async () => {
    const box = await load()
    const inspect = vi.spyOn(await import('../../api/newEdits'), 'losesEdits')
    const checks = vi.spyOn(await import('../../api/oldServer'), 'keepsNewEdits')
    try {
      await box.openOutbox('u')
      const count = 201
      box.queueEdits('p', manyEdits(count))
      expect(await box.sendNow()).toBe(true)
      expect(api.saveManyEdits).toHaveBeenCalledTimes(5)
      expect(inspect).toHaveBeenCalledTimes(count)
      // No new filter of every remaining entry after each batch.
      expect(checks.mock.calls.length).toBeLessThan(2 * count)
    } finally {
      checks.mockRestore()
      inspect.mockRestore()
    }
  })

  it('refreshes unsent requests when changes arrive and sends phone photos first', async () => {
    const box = await load()
    await box.openOutbox('u')
    box.noteServerPhotos('q', [{ id: 'local', on_phone: true }] as never)
    box.queueEdits('p', manyEdits(51))
    api.saveManyEdits.mockImplementationOnce(async () => {
      box.queueEdits('p', { 'photo-50': { grain: 99 } })
      box.queueEdits('q', { local: { grain: 1 } })
      return { items: [], refused: [] }
    })
    expect(await box.sendNow()).toBe(true)
    expect(api.saveManyEdits.mock.calls.map(([project]) => project)).toEqual(['p', 'q', 'p'])
    expect(api.saveManyEdits.mock.lastCall![1]).toMatchObject([
      { assetId: 'photo-50', adjustments: { grain: 99 } },
    ])
  })

  it('includes the basis when the next batch has aged during a request', async () => {
    const box = await load()
    await box.openOutbox('u')
    box.noteServerPhotos('p', [{ id: 'photo-50', turn: 1 }] as never)
    box.queueEdits('p', manyEdits(51))
    api.saveManyEdits.mockImplementationOnce(async () => {
      vi.setSystemTime(Date.now() + 30_001)
      return { items: [], refused: [] }
    })
    expect(await box.sendNow()).toBe(true)
    expect(api.saveManyEdits).toHaveBeenCalledOnce()
    expect(sendDeviceChanges.mock.lastCall![1]).toMatchObject([
      { asset_id: 'photo-50', edits: { turn: 1, now: { grain: 50 } } },
    ])
  })

  it('keeps late marks and edits together across the 200-photo limit', async () => {
    const photos = Array.from({ length: 201 }, (_, i) => ({
      projectId: 'p',
      assetId: 'photo-' + i,
      at: i,
      base: {},
    }))
    const entries = [
      ...photos.map((photo) => ({ ...photo, kind: 'edits', adjustments: { grain: 1 } })),
      ...photos.map((photo) => ({
        ...photo,
        at: photo.at + 201,
        kind: 'marks',
        marks: { rating: 5 },
      })),
    ]
    localStorage.setItem('arciva:unsaved:u:1', JSON.stringify(entries))
    const box = await load()
    await box.openOutbox('u')
    expect(await box.sendNow()).toBe(true)
    expect(sendDeviceChanges.mock.calls.map(([, list]) => list.length)).toEqual([200, 1])
    expect(sendDeviceChanges.mock.calls.flatMap(([, list]) => list)).toMatchObject(
      photos.map(({ assetId }) => ({
        asset_id: assetId,
        edits: { now: { grain: 1 } },
        marks: { now: { rating: 5 } },
      }))
    )
  })

  it('groups marks by project and exact changes in first-seen order', async () => {
    const entries = [
      ['p', 'a', { rating: 4 }],
      ['p', 'b', { rating: 4, picked: false }],
      ['q', 'c', { rating: 4 }],
      ['p', 'd', { rating: 4 }],
    ].map(([projectId, assetId, marks]) => ({ projectId, assetId, marks, at: 1, kind: 'marks' }))
    localStorage.setItem('arciva:unsaved:u:1', JSON.stringify(entries))
    const box = await load()
    await box.openOutbox('u')
    expect(await box.sendNow()).toBe(true)
    expect(api.updateAssetInteractions.mock.calls.map(([id, marks]) => [id, marks])).toEqual([
      ['p', { assetIds: ['a', 'd'], rating: 4 }],
      ['p', { assetIds: ['b'], rating: 4, picked: false }],
      ['q', { assetIds: ['c'], rating: 4 }],
    ])
  })

  it('skips later batches already confirmed by pagehide requests', async () => {
    const box = await load()
    await box.openOutbox('u')
    box.queueEdits('p', manyEdits(51))
    box.queueEdits('q', { other: { grain: 1 } })
    window.dispatchEvent(new Event('pagehide'))
    // Resume before the keepalive promises have settled.
    expect(await box.sendNow()).toBe(true)
    expect(
      api.saveManyEdits.mock.calls.map(([id, list, options]) => [
        id,
        list.length,
        !!options.keepalive,
      ])
    ).toEqual([
      ['p', 50, true],
      ['q', 1, true],
      ['p', 50, false],
      ['p', 1, false],
    ])
  })

  it('discards unsent batches when another account opens', async () => {
    const box = await load()
    await box.openOutbox('u')
    box.queueEdits('p', manyEdits(51))
    const sending = box.sendNow()
    await box.openOutbox('other')
    box.queueEdits('q', { other: { grain: 1 } })
    await sending
    expect(api.saveManyEdits).toHaveBeenCalledOnce()
    expect(await box.sendNow()).toBe(true)
    expect(api.saveManyEdits.mock.calls.map(([id]) => id)).toEqual(['p', 'q'])
    expect(box.waitingEdits('p', 'photo-50')).toBeNull()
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

  it('does not write all that waits after every request', async () => {
    const box = await load()
    box.openOutbox('u')
    const write = vi.spyOn(Storage.prototype, 'setItem')
    const photo = (index: number) => [`photo-${index}`, { grain: 1 }]
    box.queueEdits('p', Object.fromEntries(Array.from({ length: 170 }, (_, i) => photo(i))))
    const kept = () => Object.values(localStorage).flatMap((text) => JSON.parse(text) as Entry[])
    expect(kept()).toHaveLength(170)
    write.mockClear()

    let answer = (_: unknown) => {}
    api.saveManyEdits
      .mockResolvedValueOnce({ items: [], refused: [] })
      .mockResolvedValueOnce({ items: [], refused: [] })
      .mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const sent = box.sendNow()
    await vi.advanceTimersByTimeAsync(900)
    expect(api.saveManyEdits).toHaveBeenCalledTimes(3)
    expect(write).not.toHaveBeenCalled()
    // Closed now, only the partially sent group needs a replacement.
    window.dispatchEvent(new Event('pagehide'))
    expect(write).toHaveBeenCalledOnce()
    expect(JSON.parse(write.mock.lastCall![1]).length).toBeLessThan(70)
    expect(
      kept()
        .map((entry) => entry.assetId)
        .sort()
    ).toEqual(Array.from({ length: 70 }, (_, i) => `photo-${i + 100}`))

    answer({ items: [], refused: [] })
    expect(await sent).toBe(true)
    expect(localStorage).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(5000)
    expect(localStorage).toHaveLength(0)
    write.mockRestore()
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

  it('says what late changes were based on', async () => {
    const box = await load()
    const events: unknown[] = []
    box.onOutboxEvent((event) => events.push(event))
    box.openOutbox('u')
    const photo = { id: 'a', rating: 2, picked: true, turn: 1 }
    box.noteServerPhotos('p', [
      { ...photo, metadata_state: { edits: { quick_fix: { grain: 1 } } } },
    ] as never)
    api.saveManyEdits.mockRejectedValue(failure())
    box.queueEdits('p', { a: { grain: 2 } })
    box.queueEdits('p', { a: { grain: 3 } })
    box.queueMarks('p', ['a'], { rating: 5 })
    box.queueMarks('p', ['a'], { rejected: true })
    await vi.advanceTimersByTimeAsync(20_000)
    expect(sendDeviceChanges).not.toHaveBeenCalled()

    sendDeviceChanges.mockResolvedValue([
      { project_id: 'p', asset_id: 'a', result: 'saved', version: 'Browser, 2026' },
    ])
    await vi.advanceTimersByTimeAsync(40_000)
    expect(sendDeviceChanges).toHaveBeenCalledOnce()
    const [, [change]] = sendDeviceChanges.mock.lastCall!
    expect(change).toMatchObject({
      project_id: 'p',
      asset_id: 'a',
      edits: { base: { grain: 1 }, now: { grain: 3 }, turn: 1 },
      marks: {
        base: { rating: 2, color_label: 'None', flag: 'picked' },
        now: { rating: 5, flag: 'rejected' },
      },
    })
    expect(events).toContainEqual({ type: 'merged', projectId: 'p', assetIds: ['a'] })
    expect(events).toContainEqual({ type: 'saved', projectId: 'p', items: [], assetIds: ['a'] })
    expect(box.outboxState()).toMatchObject({ waiting: 0, problem: null })
  })

  it('bases a change on the one that was sent before', async () => {
    const box = await load()
    box.openOutbox('u')
    box.noteServerPhotos('p', [{ id: 'a' }] as never)
    let answer = (_: unknown) => {}
    api.saveManyEdits.mockImplementationOnce(() => new Promise((done) => (answer = done)))
    box.queueEdits('p', { a: { grain: 1 } })
    const sent = box.sendNow()
    box.queueEdits('p', { a: { grain: 2 } })
    api.saveManyEdits.mockRejectedValue(failure())
    answer({ items: [], refused: [] })
    await sent
    await vi.advanceTimersByTimeAsync(60_000)
    const [, [change]] = sendDeviceChanges.mock.lastCall!
    expect(change.edits).toMatchObject({ base: { grain: 1 }, now: { grain: 2 } })
  })

  it('sends what is left of a photo that is gone to nobody', async () => {
    const before = await load()
    before.openOutbox('u')
    before.noteServerPhotos('p', [{ id: 'a' }] as never)
    before.queueEdits('p', { a: { grain: 1 } })
    const after = await load()
    const events: unknown[] = []
    after.onOutboxEvent((event) => events.push(event))
    sendDeviceChanges.mockResolvedValue([{ project_id: 'p', asset_id: 'a', result: 'gone' }])
    after.openOutbox('u')
    await vi.advanceTimersByTimeAsync(0)
    expect(events[0]).toMatchObject({ type: 'refused', assetIds: ['a'] })
    expect(localStorage).toHaveLength(0)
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

  it('puts together what several pages have kept of a photo', async () => {
    const mark = (at: number, marks: object, base?: object) => [
      { kind: 'marks', projectId: 'p', assetId: 'a', at, marks, base },
    ]
    localStorage.setItem('arciva:unsaved:u:2', JSON.stringify(mark(20, { rejected: true })))
    localStorage.setItem(
      'arciva:unsaved:u:1',
      JSON.stringify(mark(10, { rating: 5 }, { rating: 1 }))
    )
    const box = await load()
    api.updateAssetInteractions.mockRejectedValue(failure())
    sendDeviceChanges.mockRejectedValue(failure())
    box.openOutbox('u')
    expect(box.waitingMarks('p', 'a')).toEqual({ rating: 5, rejected: true, picked: false })
    await vi.advanceTimersByTimeAsync(0)
    expect(sendDeviceChanges.mock.lastCall![1][0].marks.base).toEqual({ rating: 1 })
  })
})

describe('the outbox in the file of the app', () => {
  /** A file that takes a while. */
  function file() {
    const kept = new Map<string, Entry>()
    const keyOf = ({ kind, projectId, assetId }: Entry) => `${kind}/${projectId}/${assetId}`
    return {
      kept,
      failing: false,
      open: async () => [...kept.values()],
      async save(changed: Entry[], removed: Entry[]) {
        await new Promise((done) => setTimeout(done, 30))
        if (this.failing) throw new Error('full')
        removed.forEach((entry) => kept.delete(keyOf(entry)))
        changed.forEach((entry) => kept.set(keyOf(entry), entry))
      },
    }
  }

  it.each([[false], [true]])(
    'gets a change that was made while another one was written, after the end of the session: %s',
    async (failing) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      const box = await load()
      api.updateAssetInteractions.mockRejectedValue(failure())
      const app = file()
      await box.openOutbox('u', app)
      box.queueMarks('p', ['a'], { rating: 5 })
      await vi.advanceTimersByTimeAsync(5)
      box.queueMarks('p', ['b'], { rating: 4 })
      app.failing = failing
      const closed = box.openOutbox(null)
      expect(box.outboxState().waiting).toBe(0)
      await vi.advanceTimersByTimeAsync(200)
      await closed
      const inBrowser = Object.values(localStorage).flatMap((text) => JSON.parse(text) as Entry[])
      expect((failing ? inBrowser : [...app.kept.values()]).map(({ assetId }) => assetId)).toEqual([
        'a',
        'b',
      ])
    }
  )

  it('removes a change confirmed while the file is being written even on logout', async () => {
    const box = await load()
    const app = file()
    await box.openOutbox('u', app)
    box.queueEdits('p', { a: { grain: 1 } })
    await vi.advanceTimersByTimeAsync(5)
    expect(await box.sendNow()).toBe(true)
    const closed = box.openOutbox(null)
    await vi.advanceTimersByTimeAsync(100)
    await closed
    expect(app.kept.size).toBe(0)
  })

  it('keeps a new edit while the app is removing the previous one', async () => {
    const box = await load()
    const app = file()
    const save = vi.spyOn(app, 'save')
    await box.openOutbox('u', app)
    box.queueEdits('p', { a: { grain: 1 } })
    await vi.advanceTimersByTimeAsync(35)
    expect(await box.sendNow()).toBe(true)
    await vi.advanceTimersByTimeAsync(5)
    box.queueEdits('p', { a: { grain: 2 } })
    box.queueEdits('p', { a: { grain: 3 } })
    await vi.advanceTimersByTimeAsync(90)
    expect(save).toHaveBeenCalledTimes(3)
    expect(save.mock.calls[1]).toMatchObject([[], [{ assetId: 'a' }]])
    expect(app.kept.get('edits/p/a')).toMatchObject({ adjustments: { grain: 3 } })
  })

  it('leaves browser storage alone once the app has opened its file', async () => {
    const box = await load()
    const app = file()
    await box.openOutbox('u', app)
    const remove = vi.spyOn(Storage.prototype, 'removeItem')
    try {
      box.queueEdits('p', { a: { grain: 1 } })
      await vi.advanceTimersByTimeAsync(35)
      expect(app.kept.size).toBe(1)
      expect(remove).not.toHaveBeenCalled()
    } finally {
      remove.mockRestore()
    }
  })

  it('clears the browser backup if a retry succeeds during logout', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const box = await load()
    const app = file()
    await box.openOutbox('u', app)
    app.failing = true
    box.queueEdits('p', { a: { grain: 1 } })
    await vi.advanceTimersByTimeAsync(35)
    expect(localStorage).toHaveLength(1)
    app.failing = false
    expect(await box.sendNow()).toBe(true)
    await vi.advanceTimersByTimeAsync(5)
    const closed = box.openOutbox(null)
    await vi.advanceTimersByTimeAsync(100)
    await closed
    expect(localStorage).toHaveLength(0)
    expect(app.kept.size).toBe(0)
  })

  it('is only read again after that', async () => {
    const box = await load()
    api.updateAssetInteractions.mockRejectedValue(failure())
    const app = file()
    await box.openOutbox('u', app)
    box.queueMarks('p', ['a'], { rating: 5 })
    void box.openOutbox(null)
    const again = box.openOutbox('u', app)
    await vi.advanceTimersByTimeAsync(200)
    await again
    expect(box.waitingMarks('p', 'a')).toEqual({ rating: 5 })
  })
})

it('keeps waiting bases during eviction and takes over the latest confirmation on refresh', async () => {
  const box = await load()
  await box.openOutbox('u')
  const rows = (grain: number) => [{ id: 'a', metadata_state: { edits: { quick_fix: { grain } } } }]
  box.noteServerPhotos('p', rows(1) as never)
  box.queueEdits('p', { a: { grain: 2 } })
  api.saveManyEdits.mockResolvedValueOnce({ items: rows(2), refused: [] })
  await box.sendNow()
  box.noteServerPhotos('p', rows(1) as never, () => false, true)
  box.queueEdits('p', { a: { grain: 3 } })
  box.forgetServerPhotos('p')
  box.queueEdits('p', { a: { grain: 4 } })
  box.noteServerPhotos('q', rows(5) as never)
  box.forgetServerPhotos('q')
  box.noteServerPhotos('q', rows(6) as never)
  box.queueEdits('q', { a: { grain: 7 } })
  const kept = Object.values(localStorage).flatMap((text) => JSON.parse(text) as Entry[])
  expect(kept.find((item) => item.projectId === 'p')?.base).toMatchObject({
    adjustments: { grain: 2 },
  })
  expect(kept.find((item) => item.projectId === 'q')?.base).toMatchObject({
    adjustments: { grain: 6 },
  })
})
