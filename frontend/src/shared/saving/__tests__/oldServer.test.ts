import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LOOK, lost, NEW_KINDS, OLD_KINDS } from '../../api/__tests__/oldEdits'
import { NEW_EDITS } from '../../api/newEdits'

/** What waits for a server that is older than the app, through the real requests. */

/** As Arciva 0.55 answers: it leaves out what it does not know, and says "saved". */
const server = {
  edits: new Map<string, unknown>(),
  stars: new Map<string, number>(),
  features: [] as string[],
  status: 200,
  offline: false,
}
const keep = (edits: unknown) => (server.features.includes(NEW_EDITS) ? edits : lost(edits))

async function answer(url: string, init?: RequestInit): Promise<Response> {
  if (server.offline) throw new TypeError('Failed to fetch')
  const body = init?.body ? JSON.parse(init.body as string) : null
  if (url.endsWith('/v1/features')) {
    if (server.status !== 200) return new Response('', { status: server.status })
    return Response.json({ features: server.features })
  }
  if (url.endsWith('quick-fix:batch')) {
    for (const { asset_id, adjustments } of body.items)
      server.edits.set(asset_id, plain(keep(adjustments)))
    return Response.json({ items: [], refused: [] })
  }
  if (url.endsWith('interactions:apply')) {
    for (const id of body.asset_ids) server.stars.set(id, body.rating)
    return Response.json({ items: [] })
  }
  for (const { asset_id, edits, marks } of body.photos) {
    if (edits) server.edits.set(asset_id, plain(keep(edits.now)))
    if (marks) server.stars.set(asset_id, marks.now.rating)
  }
  return Response.json(
    body.photos.map((photo: object) => ({ ...photo, result: 'saved', version: null }))
  )
}
/** Without the empty parts that every request has. */
const plain = (edits: unknown) =>
  JSON.parse(
    JSON.stringify(edits, (_, value) => (value === null || value?.length === 0 ? undefined : value))
  )

const load = async () => {
  vi.resetModules()
  const box = await import('../outbox')
  box.openOutbox('u')
  return box
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  server.edits.clear()
  server.stars.clear()
  Object.assign(server, { features: ['photo-source'], status: 200, offline: false })
  vi.stubGlobal('fetch', vi.fn(answer))
})
afterEach(() => {
  vi.doUnmock('../../api/newEdits')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const questions = () =>
  vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/v1/features')).length
const later = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)

it.each(NEW_KINDS)('keeps %s until the server was updated', async (_, edits) => {
  const box = await load()
  const known = { exposure: { exposure: 0.4 } }
  box.queueEdits('p', { a: edits as Record<string, unknown>, b: known })
  box.queueMarks('p', ['a', 'b'], { rating: 4 })
  await later(2)
  expect([...server.stars]).toEqual([
    ['a', 4],
    ['b', 4],
  ])
  expect([...server.edits]).toEqual([['b', known]])
  expect(box.outboxState()).toMatchObject({ waiting: 1, problem: 'server-old', sending: false })
  expect(box.waitingEdits('p', 'a')).toEqual(edits)

  server.features = [NEW_EDITS]
  await later(61)
  expect(server.edits.get('a')).toEqual(plain(edits))
  expect(box.outboxState()).toMatchObject({ waiting: 0, problem: null })
})

it('still saves other changes at once', async () => {
  const box = await load()
  const told = vi.fn()
  box.onOutboxEvent((event) => event.type === 'server-old' && told(event.projectId))
  box.queueEdits('p', { a: LOOK })
  await later(2)
  expect(box.outboxState().problem).toBe('server-old')
  box.queueEdits('p', { b: OLD_KINDS })
  await later(2)
  expect(server.edits.get('b')).toEqual(plain(OLD_KINDS))
  expect(box.outboxState()).toMatchObject({ waiting: 1, problem: 'server-old' })
  // Said once, and again when the user asks.
  await later(120)
  expect(told.mock.calls).toEqual([['p']])
  box.tryAgain()
  await later(1)
  expect(told).toHaveBeenCalledTimes(2)
  // The look is taken off again.
  box.queueEdits('p', { a: { exposure: { exposure: 1 } } })
  await later(2)
  expect(server.edits.get('a')).toEqual({ exposure: { exposure: 1 } })
  expect(box.outboxState()).toMatchObject({ waiting: 0, problem: null })
})

it('sends edits of an earlier visit only after the update, their stars before', async () => {
  const before = await load()
  before.noteServerPhotos('p', [{ id: 'a', rating: 0 }] as never)
  server.offline = true
  before.queueEdits('p', { a: LOOK })
  before.queueMarks('p', ['a'], { rating: 5 })
  await later(1)
  expect(before.outboxState().problem).toBe('offline')

  server.offline = false
  const box = await load()
  await later(1)
  expect([...server.stars]).toEqual([['a', 5]])
  expect(server.edits.size).toBe(0)
  expect(box.outboxState()).toMatchObject({ waiting: 1, problem: 'server-old' })

  server.features = [NEW_EDITS]
  await load()
  await later(1)
  expect(server.edits.get('a')).toEqual(plain(LOOK))
})

it.each([
  ['server', { status: 502 }],
  ['server', { status: 401 }],
])('does not speak of an update while nobody knows: %s %j', async (problem, trouble) => {
  Object.assign(server, trouble)
  const box = await load()
  box.queueEdits('p', { a: LOOK, b: OLD_KINDS })
  await later(1)
  expect([...server.edits.keys()]).toEqual(['b'])
  expect(box.outboxState()).toMatchObject({ waiting: 1, problem })
  Object.assign(server, { status: 200, features: [NEW_EDITS] })
  await later(6)
  expect(server.edits.get('a')).toEqual(plain(LOOK))
})

it('sends nothing that would be lost when the page is closed', async () => {
  const box = await load()
  box.queueEdits('p', { a: LOOK, b: { exposure: { exposure: 1 } } })
  window.dispatchEvent(new Event('pagehide'))
  await later(0)
  expect([...server.edits.keys()]).toEqual(['b'])
  expect(box.waitingEdits('p', 'a')).toEqual(LOOK)
})

it('waits for a photo of the phone that the server has got meanwhile', async () => {
  const box = await load()
  box.noteServerPhotos('p', [{ id: 'a', on_phone: true }] as never)
  // There is no library here, so the request goes to the server at once.
  box.queueEdits('p', { a: LOOK })
  await later(2)
  expect(server.edits.size).toBe(0)
  expect(box.outboxState()).toMatchObject({ waiting: 1, problem: 'server-old' })
})

it.each(NEW_KINDS)('sends edits that replace %s', async (_, edits) => {
  const before = await load()
  before.noteServerPhotos('p', [
    { id: 'a', rating: 0, metadata_state: { edits: { quick_fix: edits } } },
  ] as never)
  server.offline = true
  before.queueEdits('p', { a: { exposure: { exposure: 1 } } })
  await later(1)
  server.offline = false
  const box = await load()
  await later(1)
  expect([...server.edits]).toEqual([['a', { exposure: { exposure: 1 } }]])
  expect(box.outboxState()).toMatchObject({ waiting: 0, problem: null })
  // Nothing of it would be lost, so nobody asks.
  expect(questions()).toBe(0)
})

it.each([
  ['at once', false],
  ['after another visit', true],
])('waits with what only the request finds, and sends the rest: %s', async (_, again) => {
  vi.doMock('../../api/newEdits', async (load) => ({
    ...(await load<typeof import('../../api/newEdits')>()),
    losesEdits: () => false,
  }))
  let box = await load()
  box.noteServerPhotos('p', [
    { id: 'a', rating: 0 },
    { id: 'b', rating: 0 },
  ] as never)
  server.offline = again
  box.queueEdits('p', { a: LOOK })
  box.queueMarks('q', ['b'], { rating: 3 })
  await later(1)
  if (again) {
    // This page is closed.
    await box.openOutbox(null)
    server.offline = false
    vi.mocked(fetch).mockClear()
    box = await load()
    await later(1)
  }
  expect(questions()).toBe(1)
  expect(server.edits.size).toBe(0)
  expect(box.waitingEdits('p', 'a')).toEqual(LOOK)
  expect(box.outboxState()).toMatchObject({ waiting: 1, problem: 'server-old', sending: false })
  expect([...server.stars]).toEqual([['b', 3]])
  // Once a minute, and not more.
  await later(55)
  expect(questions()).toBe(1)
  await later(60)
  expect(questions()).toBe(2)
  server.features = [NEW_EDITS]
  await later(60)
  expect(server.edits.get('a')).toEqual(plain(LOOK))
  expect(box.outboxState()).toMatchObject({ waiting: 0, problem: null })
})
