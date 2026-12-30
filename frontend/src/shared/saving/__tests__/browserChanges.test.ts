import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Entry } from '../outbox'

const api = vi.hoisted(() => ({ saveManyEdits: vi.fn(), updateAssetInteractions: vi.fn() }))
vi.mock('../../api/assets', () => api)
const sendDeviceChanges = vi.hoisted(() => vi.fn())
vi.mock('../../api/deviceChanges', () => ({ sendDeviceChanges, MAX_CHANGES: 200 }))

async function page(user = 'u') {
  vi.resetModules()
  const box = await import('../outbox')
  void box.openOutbox(user)
  return box
}

const edit = (assetId: string, grain: number): Entry => ({
  kind: 'edits',
  projectId: 'p',
  assetId,
  adjustments: { grain },
  at: grain,
})
const offline = new TypeError('offline')
const legacy = 'arciva:unsaved:u:old'

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  api.saveManyEdits.mockReset().mockRejectedValue(offline)
  api.updateAssetInteractions.mockReset().mockRejectedValue(offline)
  sendDeviceChanges.mockReset().mockRejectedValue(offline)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('encodes only the latest recipe and writes a bounded part of a large queue', async () => {
  const box = await page()
  box.noteServerPhotos('p', [
    { id: 'a7', turn: 1, metadata_state: { edits: { quick_fix: { grain: 3 } } } },
  ] as never)
  let encoded = 0
  const recipe = (grain: number) => ({
    grain,
    get mask() {
      encoded++
      return 'x'.repeat(500)
    },
  })
  const write = vi.spyOn(Storage.prototype, 'setItem')
  box.queueEdits(
    'p',
    Object.fromEntries(Array.from({ length: 1000 }, (_, i) => ['a' + i, recipe(i)]))
  )
  const written = () => write.mock.calls.reduce((sum, [, text]) => sum + text.length, 0)
  const initial = written()
  expect(initial).toBeGreaterThan(500_000)
  write.mockClear()
  encoded = 0
  box.queueEdits('p', { a7: recipe(77) })
  expect(encoded).toBe(1)
  expect(written()).toBeGreaterThan(500)
  expect(written()).toBeLessThan(initial / 20)

  write.mockClear()
  const again = await page()
  expect(write).not.toHaveBeenCalled()
  expect(again.outboxState().waiting).toBe(1000)
  expect(again.waitingEdits('p', 'a999')?.grain).toBe(999)
  expect(again.waitingEdits('p', 'a7')?.grain).toBe(77)
  expect(sendDeviceChanges.mock.lastCall![1][0].edits).toMatchObject({
    now: { grain: 77 },
    base: { grain: 3 },
    turn: 1,
  })
})

it('isolates repeated edits while one pass through the photos keeps a single group', async () => {
  const box = await page()
  const ids = Array.from({ length: 20 }, (_, i) => 'a' + i)
  box.queueEdits('p', Object.fromEntries(ids.map((id) => [id, { grain: 1 }])))
  for (const id of ids) box.queueEdits('p', { [id]: { grain: 2 } })
  expect(localStorage).toHaveLength(1)
  box.queueEdits('p', { a19: { grain: 3 } })
  const write = vi.spyOn(Storage.prototype, 'setItem')
  box.queueEdits('p', { a19: { grain: 4 } })
  expect(write).toHaveBeenCalledOnce()
  expect(JSON.parse(write.mock.lastCall![1])).toEqual([expect.objectContaining({ assetId: 'a19' })])
  const again = await page()
  expect(again.outboxState().waiting).toBe(20)
  for (const id of ids) expect(again.waitingEdits('p', id)?.grain).toBe(id === 'a19' ? 4 : 2)
})

it('recovers both parts if the store fills while splitting a group', async () => {
  const box = await page()
  box.queueEdits('p', { a: { grain: 1 }, b: { grain: 2 } })
  box.queueEdits('p', { a: { grain: 3 } })
  const real = Storage.prototype.setItem
  let writes = 0
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key,
    value
  ) {
    if (this === localStorage && ++writes === 2)
      throw new DOMException('full', 'QuotaExceededError')
    real.call(this, key, value)
  })
  box.queueEdits('p', { a: { grain: 4 } })
  expect(sessionStorage).toHaveLength(1)
  expect(JSON.parse(Object.values(sessionStorage)[0])).toHaveLength(1)
  full.mockRestore()
  const again = await page()
  expect(again.waitingEdits('p', 'a')?.grain).toBe(4)
  expect(again.waitingEdits('p', 'b')?.grain).toBe(2)
  expect(sessionStorage).toHaveLength(0)
})

it('leaves old lists intact when the browser is full and retries new changes', async () => {
  const original = JSON.stringify([edit('a', 1)])
  localStorage.setItem(legacy, original)
  const writes = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('full', 'QuotaExceededError')
  })
  const box = await page()
  expect(localStorage.getItem(legacy)).toBe(original)
  box.queueEdits('p', { a: { grain: 2 } })
  expect(localStorage.getItem(legacy)).toBe(original)
  const leaving = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(leaving)
  expect(leaving.defaultPrevented).toBe(true)
  await box.openOutbox('other')
  expect(box.waitingEdits('p', 'a')).toBeNull()
  writes.mockRestore()
  await box.openOutbox('u')
  expect(box.waitingEdits('p', 'a')).toEqual({ grain: 2 })
  expect((await page()).waitingEdits('p', 'a')).toEqual({ grain: 2 })
})

it('does not drop other lists after an unreadable one or remove the unreadable data', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.setItem(legacy, '[')
  localStorage.setItem('arciva:unsaved:u:other', JSON.stringify([edit('a', 1)]))
  localStorage.setItem('arciva:unsaved:u:other:page', JSON.stringify([edit('b', 2)]))
  const box = await page()
  expect(box.waitingEdits('p', 'a')).toEqual({ grain: 1 })
  expect(box.waitingEdits('p', 'b')).toBeNull()
  expect(localStorage.getItem(legacy)).toBe('[')
})

it('ignores a late reply even when the new account uses the same photo and project IDs', async () => {
  const box = await page()
  const events = vi.fn()
  box.onOutboxEvent(events)
  let answer!: (answer: unknown) => void
  api.saveManyEdits.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
  box.queueEdits('p', { a: { grain: 1 } })
  const old = box.sendNow()
  await box.openOutbox('other')
  box.noteServerPhotos('p', [{ id: 'a', turn: 2 }] as never)
  box.queueEdits('p', { a: { grain: 2 } })
  answer({ items: [{ id: 'a' }], refused: [] })
  await old
  expect(events).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1001)
  const again = await page('other')
  expect(again.waitingEdits('p', 'a')).toEqual({ grain: 2 })
  expect(sendDeviceChanges.mock.lastCall![1][0].edits).toMatchObject({ base: null, turn: 2 })
})

it('does not rewrite a large list left by an earlier release for one new edit', async () => {
  const list = Array.from({ length: 1000 }, (_, i) => edit('a' + i, i))
  localStorage.setItem(legacy, JSON.stringify(list))
  const box = await page()
  const write = vi.spyOn(Storage.prototype, 'setItem')
  box.queueEdits('p', { a7: { grain: 90 } })
  expect(write).toHaveBeenCalledOnce()
  expect(JSON.parse(write.mock.lastCall![1])).toHaveLength(1)
  const again = await page()
  expect(again.outboxState().waiting).toBe(1000)
  expect(again.waitingEdits('p', 'a7')).toEqual({ grain: 90 })
})

it('does not copy back a stale neighbour when two tabs edit the same group', async () => {
  const first = await page()
  first.queueEdits('p', { a: { grain: 1 }, b: { grain: 2 } })
  const second = await page()
  first.queueEdits('p', { a: { grain: 3 } })
  second.queueEdits('p', { b: { grain: 4 } })
  const again = await page()
  expect(again.waitingEdits('p', 'a')).toEqual({ grain: 3 })
  expect(again.waitingEdits('p', 'b')).toEqual({ grain: 4 })
})

it('recovers the rest of a batch in the same tab after a quota error halfway through', async () => {
  const box = await page()
  const real = Storage.prototype.setItem
  let writes = 0
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
    this: Storage,
    key,
    value
  ) {
    if (this === localStorage && ++writes > 1) throw new DOMException('full', 'QuotaExceededError')
    real.call(this, key, value)
  })
  box.queueEdits(
    'p',
    Object.fromEntries(Array.from({ length: 100 }, (_, i) => ['a' + i, { grain: i }]))
  )
  expect(localStorage).toHaveLength(1)
  expect(sessionStorage).toHaveLength(1)
  expect(box.outboxState().savedAt).toBeNull()
  full.mockRestore()
  const again = await page()
  expect(again.outboxState().waiting).toBe(100)
  expect(again.waitingEdits('p', 'a99')).toEqual({ grain: 99 })
  expect(sessionStorage).toHaveLength(0)
  expect(Object.values(localStorage).flatMap((text) => JSON.parse(text))).toHaveLength(100)
  api.saveManyEdits.mockResolvedValue({ items: [], refused: [] })
  await vi.advanceTimersByTimeAsync(2000)
  expect(localStorage).toHaveLength(0)
})

it('keeps the original bases by project when an ID changes and counts the photo once', async () => {
  const box = await page()
  const photo = {
    id: 'a',
    rating: 1,
    turn: 1,
    metadata_state: { edits: { quick_fix: { grain: 2 } } },
  }
  box.noteServerPhotos('p', [photo] as never)
  photo.rating = 3
  photo.turn = 2
  photo.metadata_state.edits.quick_fix = { grain: 4 }
  box.noteServerPhotos('q', [photo] as never)
  box.queueEdits('p', { a: { grain: 5 } })
  box.renamePhoto('a', 'new')
  box.queueEdits('q', { new: { grain: 6 } })
  box.queueMarks('p', ['new'], { rating: 5 })
  box.queueMarks('q', ['new'], { rating: 4 })
  expect(box.outboxState().waiting).toBe(1)
  const again = await page()
  expect(again.waitingEdits('p', 'a')).toBeNull()
  expect(again.outboxState().waiting).toBe(1)
  expect(sendDeviceChanges.mock.lastCall![1]).toMatchObject([
    {
      project_id: 'p',
      asset_id: 'new',
      edits: { base: { grain: 2 }, turn: 1 },
      marks: { base: { rating: 1 } },
    },
    {
      project_id: 'q',
      asset_id: 'new',
      edits: { base: { grain: 4 }, turn: 2 },
      marks: { base: { rating: 3 } },
    },
  ])
})

it('removes only the copies that the native queue actually took over', async () => {
  localStorage.setItem(legacy, JSON.stringify([edit('a', 1)]))
  localStorage.setItem('arciva:unsaved:u:second', JSON.stringify([edit('b', 2)]))
  const box = await page('other')
  let commit!: (kept: Entry[]) => void
  const open = vi.fn(() => new Promise<Entry[]>((resolve) => (commit = resolve)))
  const opening = box.openOutbox('u', { open, save: vi.fn() })
  await vi.advanceTimersByTimeAsync(0)
  expect(localStorage).toHaveLength(2)
  const newer = JSON.stringify([edit('a', 3)])
  localStorage.setItem(legacy, newer)
  commit([edit('a', 1), edit('b', 2)])
  await opening
  expect(localStorage).toHaveLength(1)
  expect(localStorage.getItem(legacy)).toBe(newer)
})

it('keeps a new edit based on the confirmed one even on immediate reload', async () => {
  const box = await page()
  box.noteServerPhotos('p', [{ id: 'a', turn: 1 }] as never)
  box.queueEdits('p', { a: { grain: 1 } })
  api.saveManyEdits.mockResolvedValueOnce({ items: [], refused: [] })
  const pending = box.sendNow()
  box.queueEdits('p', { a: { grain: 2 } })
  await pending
  await page()
  expect(sendDeviceChanges.mock.lastCall![1][0].edits).toMatchObject({
    base: { grain: 1 },
    now: { grain: 2 },
    turn: 1,
  })
})

it('retires the old basis of an edit confirmed while a large legacy list is open', async () => {
  const box = await page('other')
  localStorage.setItem(
    legacy,
    JSON.stringify([
      { ...edit('a', 1), base: { adjustments: null, turn: 1 } },
      ...Array.from({ length: 100 }, (_, i) => edit('a' + i, i)),
    ])
  )
  sendDeviceChanges.mockResolvedValueOnce([{ project_id: 'p', asset_id: 'a', result: 'saved' }])
  void box.openOutbox('u')
  box.queueEdits('p', { a: { grain: 2 } })
  await box.sendNow()
  const again = await page()
  expect(again.outboxState().waiting).toBe(101)
  expect(sendDeviceChanges.mock.lastCall![1][0].edits).toMatchObject({
    base: { grain: 1 },
    now: { grain: 2 },
    turn: 1,
  })
})
