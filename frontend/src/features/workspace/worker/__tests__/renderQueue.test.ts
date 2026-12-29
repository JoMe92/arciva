import { expect, it, vi } from 'vitest'
import { RenderQueue, SharedInputs } from '../renderQueue'
import { ThumbSource } from '../thumbSource'
import type { QuickFixClient } from '@JoMe92/quickfix-renderer/client.js'

function gate() {
  let open!: () => void
  const promise = new Promise<void>((done) => (open = done))
  return { promise, open }
}

it('gives three turns to the open photo, then the oldest tile and keeps final renders', async () => {
  const queue = new RenderQueue()
  const signal = new AbortController().signal
  const busy = gate()
  const waiting = queue.run('tile', signal, () => busy.promise)
  const order: string[] = []
  const turns = ['one', 'two', 'draft1', 'draft2', 'draft3', 'final'].map((name, i) =>
    queue.run(i < 2 ? 'tile' : 'photo', signal, async () => order.push(name))
  )
  expect(order).toEqual([])
  busy.open()
  await Promise.all([waiting, ...turns])
  expect(order).toEqual(['draft1', 'draft2', 'draft3', 'one', 'final', 'two'])
})

it('removes a waiting turn immediately without overlapping an abandoned render', async () => {
  const queue = new RenderQueue()
  const busy = gate()
  const running = new AbortController()
  const first = queue.run('tile', running.signal, () => busy.promise)
  const cancel = new AbortController()
  const start = vi.fn(async () => undefined)
  const waiting = queue.run('photo', cancel.signal, start)
  const last = queue.run('tile', new AbortController().signal, start)
  cancel.abort()
  running.abort()
  await expect(waiting).rejects.toBe(cancel.signal.reason)
  expect(start).not.toHaveBeenCalled()
  busy.open()
  await Promise.all([first, last])
  expect(start).toHaveBeenCalledTimes(1)
})

it('reserves one read for the photo and frees the others after a failed read', async () => {
  const queue = new RenderQueue(3, 2)
  const busy = gate()
  const signal = new AbortController().signal
  const start = vi.fn(() => busy.promise)
  const tiles = Array.from({ length: 4 }, () => queue.run('tile', signal, start))
  expect(start).toHaveBeenCalledTimes(2)
  await expect(
    queue.run('photo', signal, async () => {
      throw Error('failed')
    })
  ).rejects.toThrow('failed')
  await queue.run('photo', signal, async () => undefined)
  expect(start).toHaveBeenCalledTimes(2)
  busy.open()
  await Promise.all(tiles)
  expect(start).toHaveBeenCalledTimes(4)
})

it('promotes a queued tile file when the open photo joins it', async () => {
  const inputs = new SharedInputs<string>()
  const stop = new AbortController()
  const busy = gate()
  const load = vi.fn(async () => {
    await busy.promise
    return 'file'
  })
  const waiting = ['a', 'b', 'c', 'd'].map((key) => inputs.read(key, 'tile', stop.signal, load))
  expect(load).toHaveBeenCalledTimes(3)
  const open = inputs.read('d', 'photo', stop.signal, load)
  expect(load).toHaveBeenCalledTimes(4)
  busy.open()
  const shared = await Promise.all(waiting)
  expect(await open).toBe(shared[3])
  stop.abort()
})

it('shares a pending input, transfers it once and releases a late cancelled bitmap once', async () => {
  const close = vi.fn()
  const inputs = new SharedInputs<string>(close)
  const a = new AbortController()
  const b = new AbortController()
  const ready = gate()
  const load = vi.fn(async (signal: AbortSignal) => {
    await ready.promise
    return signal.aborted ? 'late' : 'wanted'
  })
  const one = inputs.read('same', 'tile', a.signal, load)
  const two = inputs.read('same', 'photo', b.signal, load)
  a.abort()
  await expect(one).rejects.toThrow()
  expect(load).toHaveBeenCalledTimes(1)
  expect(load.mock.calls[0][0].aborted).toBe(false)
  ready.open()
  const input = await two
  expect(input.take()).toBe('wanted')
  expect(input.value).toBeUndefined()
  b.abort()
  expect(close).not.toHaveBeenCalled()
  const c = new AbortController()
  const stale = inputs.read('same', 'tile', c.signal, load)
  c.abort()
  await expect(stale).rejects.toThrow()
  expect(close).toHaveBeenCalledExactlyOnceWith('late')
})

it('transfers the original only once and keeps it pinned until the last render finishes', async () => {
  const worker = { postMessage: vi.fn() }
  const client = { render: vi.fn(async (..._args: unknown[]) => undefined) }
  const bitmap = { width: 800, height: 600, close: vi.fn() }
  const source = new ThumbSource(bitmap as unknown as ImageBitmap, 200)
  const draw = () =>
    source.render(client as unknown as QuickFixClient, worker as unknown as Worker, {})
  source.retain()
  expect(source.bytes).toBe(800 * 600 * 4)
  await draw()
  expect(source.bytes).toBe(200 * 150 * 4)
  source.release()
  expect(worker.postMessage).not.toHaveBeenCalled()
  await draw()
  const id = client.render.mock.calls[0][4]
  expect(client.render.mock.calls).toEqual([
    [bitmap, 200, 150, {}, id],
    [null, 200, 150, {}, id],
  ])
  source.release()
  expect(worker.postMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'REMOVE_THUMB',
    payload: { id },
  })
  expect(bitmap.close).not.toHaveBeenCalled()
  new ThumbSource(bitmap as unknown as ImageBitmap).release()
  expect(bitmap.close).toHaveBeenCalledTimes(1)
})
