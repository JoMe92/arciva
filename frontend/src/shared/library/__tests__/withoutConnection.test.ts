import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { unpackPhotos } from '../../../features/hub/lightPhotos'
import { wallTime } from '../photos'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'
import { JUNE, P, Q, ruleFor, start } from './start'

/** What the library shows after a start without a connection, see `offlinePage`. */

let phone: FakePhone
let server: FakeServer
type Page = Awaited<ReturnType<typeof start>>

beforeEach(() => {
  localStorage.clear()
  phone = new FakePhone()
  phone.rules = [ruleFor(P)]
  server = new FakeServer()
  server.project(P)
})
afterEach(() => {
  phone.remove()
  vi.unstubAllGlobals()
})

const id = (n: number) => idOf((0x10000 + n).toString(16))
const LIST = '/v1/image-hub/assets?mode=all&limit=5'
const SHORT = '/v1/image-hub/assets/compact?mode=all'
/** `n` counts the hours back from June, so a small number is a new photo. */
const onServer = (n: number, project = P) => server.photo(id(n), JUNE - n * 3_600_000, { project })
const onPhone = (n: number, more: object = {}) =>
  phone.photo({ id: id(n), taken: JUNE - n * 3_600_000, rule: 'camera', ...more })
const both = (n: number) => {
  onServer(n)
  onPhone(n, { onServer: true })
}

/** All photos as the interface shows them: the first page, then the short list, each photo once. */
async function shown({ ask }: Page) {
  const first = await ask(LIST)
  if (first.status !== 200) return { status: first.status, ids: [], total: 0, missing: false }
  const ids: string[] = first.body.assets.map((asset: { asset_id: string }) => asset.asset_id)
  let missing = Boolean(first.body.server_missing)
  if (first.body.next_cursor) {
    const rest = await ask(`${SHORT}&cursor=${first.body.next_cursor}`)
    if (rest.status !== 200) return { status: rest.status, ids, total: 0, missing }
    ids.push(...(await unpackPhotos(rest.body)).map((photo) => photo.asset_id))
    missing ||= Boolean(rest.body.server_missing)
  }
  return { status: 200, ids: [...new Set(ids)], total: first.body.total as number, missing }
}
const numbers = (...list: number[]) => list.map(id)
const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => id(from + index))

it('shows the kept library and new photos of the phone together', async () => {
  for (let n = 10; n < 30; n++) onServer(n)
  expect((await shown(await start(phone, server))).ids).toEqual(range(10, 30))

  server.cut = true
  for (const n of [1, 2, 3, 12, 40]) onPhone(n)
  const { ids, total, missing } = await shown(await start(phone, server))
  expect(ids.slice().sort()).toEqual([...numbers(1, 2, 3), ...range(10, 30), id(40)].sort())
  expect(ids.slice(0, 5)).toEqual(numbers(1, 2, 3, 10, 11))
  // One is on both: the server had it before the phone knew.
  expect(total).toBe(25)
  expect(missing).toBe(false)
})

it('finds the kept rest, however many photos are new', async () => {
  for (let n = 100; n < 120; n++) onServer(n)
  await shown(await start(phone, server))
  server.cut = true
  for (let n = 0; n < 60; n++) onPhone(n)
  const { ids, missing } = await shown(await start(phone, server))
  expect(ids).toEqual([...range(0, 60), ...range(100, 120)])
  expect(missing).toBe(false)
})

it.each(['first', 'between'])(
  'has short pages, and asks the server for the same ones as without the phone, new ones %s',
  async (where) => {
    for (let n = 10; n < 30; n++) onServer(n)
    const pages = () => [...server.kept.keys()].filter((address) => address.includes('image-hub'))
    const plain = (await shown(await start(phone, server))).ids
    const before = pages()
    expect(plain).toEqual(range(10, 30))

    if (where === 'between') onServer(0)
    server.kept.clear()
    for (let n = 1; n < 10; n++) onPhone(n)
    onPhone(60, { taken: JUNE - 12.5 * 3_600_000 })
    const page = await start(phone, server)
    const all = [...(where === 'between' ? [id(0)] : []), ...range(1, 13), id(60), ...range(13, 30)]
    expect((await page.ask(LIST)).body.assets).toHaveLength(5)
    expect((await shown(page)).ids).toEqual(all)
    expect(pages().filter((address) => !/limit=1(&|$)/.test(address))).toEqual(before)

    server.cut = true
    const { ids, missing } = await shown(await start(phone, server))
    expect(ids).toEqual(all)
    expect(missing).toBe(false)
  }
)

it.each([3, 5, 20])('has short pages without a connection, with %i kept photos', async (kept) => {
  for (let n = 0; n < kept; n++) onServer(100 + 2 * n)
  await shown(await start(phone, server))
  server.cut = true
  // Every second one is in the kept list as well, and some were sent since then.
  for (let n = 0; n < 40; n++) onPhone(100 + n, { onServer: n % 3 === 0 || n % 2 === 0 })
  const page = await start(phone, server)
  const { body } = await page.ask(LIST)
  expect(body.assets).toHaveLength(5)
  const { ids, total, missing } = await shown(page)
  const all = [...range(100, 140), ...range(140, 100 + 2 * kept)]
  expect(ids).toEqual(all.filter((one, place) => place < 40 || !(place % 2)))
  expect(missing).toBe(false)
  // Of a longer list, nobody knows which sent photos the later pages have.
  if (kept <= 5) expect(total).toBe(ids.length)
  // Once more, page by page.
  const found: string[] = []
  for (let cursor: string | null = '0'; cursor !== null && found.length < 200;) {
    const { body: next } = await page.ask(cursor === '0' ? LIST : `${LIST}&cursor=${cursor}`)
    found.push(...next.assets.map((asset: { asset_id: string }) => asset.asset_id))
    cursor = next.next_cursor
  }
  expect(found.length).toBeLessThan(200)
  // Of 20, the app has kept only the short list after the first page.
  const known = kept <= 5 ? ids : range(100, 140)
  expect([...new Set(found)].sort()).toEqual([...known].sort())
})

it('knows in the short list what the first page had no room for', async () => {
  server.project(Q)
  for (let n = 10; n < 20; n++) onServer(n, n === 12 ? Q : P)
  for (let n = 1; n < 5; n++) onPhone(n)
  const { ask } = await start(phone, server)
  const { body } = await ask(LIST)
  expect(body.assets.map((asset: { asset_id: string }) => asset.asset_id)).toEqual([
    ...range(1, 5),
    id(10),
  ])
  const rest = await ask(`${SHORT}&cursor=${body.next_cursor}&member_of=${Q}`)
  const photos = await unpackPhotos(rest.body, Q)
  expect(photos.map((photo) => photo.asset_id)).toEqual(range(11, 20))
  expect(photos.filter((photo) => photo.projects).map((photo) => photo.asset_id)).toEqual([id(12)])
  // As the server writes it: what the clock showed.
  expect(photos[0].taken_at).toBe(wallTime(JUNE - 11 * 3_600_000))
})

describe.each(['short list', 'pages'])(
  'loses no photo that waited for the next page: %s',
  (kind) => {
    /** The upload of a photo of the phone ends. */
    const send = (n: number) => {
      onServer(n)
      phone.uploaded(id(n))
    }
    it.each<[string, () => void, string[]]>([
      ['an older one is added', () => onServer(50), [...range(1, 5), ...range(10, 30), id(50)]],
      [
        'one is added between them',
        () => server.photo(id(60), JUNE - 12.5 * 3_600_000, { project: P }),
        [...range(1, 5), ...range(10, 13), id(60), ...range(13, 30)],
      ],
      [
        'one of them is deleted',
        () => (server.photos.get(id(12))!.state = 'deleted'),
        [...range(1, 5), ...numbers(10, 11), ...range(13, 30)],
      ],
      ['one of the first page is sent', () => send(3), [...range(1, 5), ...range(10, 30)]],
      [
        'all of the phone are sent',
        () => [1, 2, 3, 4].forEach(send),
        [...range(1, 5), ...range(10, 30)],
      ],
      ['a later one is sent', () => send(20), [...range(1, 5), ...range(10, 30)]],
      [
        'the phone does not know yet that one is sent',
        () => onServer(3),
        [...range(1, 5), ...range(10, 30)],
      ],
    ])('%s', async (_, change, expected) => {
      for (let n = 10; n < 30; n++) if (n !== 20) onServer(n)
      for (const n of [1, 2, 3, 4, 20]) onPhone(n)
      const { ask } = await start(phone, server)
      const { body } = await ask(LIST)
      const found = body.assets.map((asset: { asset_id: string }) => asset.asset_id)
      expect(found).toEqual([...range(1, 5), id(10)])

      change()
      let cursor = body.next_cursor
      while (cursor && found.length < 200) {
        const path = `${kind === 'pages' ? LIST : SHORT}&cursor=${cursor}`
        const { status, body: next } = await ask(path)
        expect(status).toBe(200)
        const photos = kind === 'pages' ? next.assets : await unpackPhotos(next)
        found.push(...photos.map((asset: { asset_id: string }) => asset.asset_id))
        cursor = next.next_cursor
      }
      // The interface shows each photo once.
      const all = [...new Set<string>(found)].sort()
      expect(all).toEqual(expected.sort())
    })
  }
)

it('finds the kept rest after photos of the phone have been sent', async () => {
  for (let n = 10; n < 30; n++) onServer(n)
  for (const n of [1, 2, 3, 15, 25]) onPhone(n)
  const before = (await shown(await start(phone, server))).ids
  // The upload in the background, whose new state no list has asked for.
  for (const n of [1, 2, 3, 15, 25]) {
    onServer(n)
    phone.db.prepare('UPDATE photos SET onServer = 1 WHERE id = ?').run(id(n))
  }
  server.cut = true
  onPhone(0)
  const { ids, missing } = await shown(await start(phone, server))
  expect(ids).toEqual([id(0), ...before])
  expect(missing).toBe(false)
})

it.each([true, false])(
  'finds it after everything was sent, places forgotten: %s',
  async (forgotten) => {
    for (let n = 10; n < 30; n++) onServer(n)
    const { ids: before } = await shown(await start(phone, server))
    for (const n of [1, 2, 11]) both(n)
    server.cut = true
    const page = await start(phone, server)
    const { body } = await page.ask(LIST)
    if (forgotten) page.currentLibrary()!.places.clear()
    const rest = await page.ask(`${SHORT}&cursor=${body.next_cursor}`)
    expect(rest.body.server_missing).toBeUndefined()
    const later = (await unpackPhotos(rest.body)).map((photo) => photo.asset_id)
    const all = [...body.assets.map((asset: { asset_id: string }) => asset.asset_id), ...later]
    expect([...new Set(all)]).toEqual([...numbers(1, 2), ...before])
  }
)

it('shows all files of the phone if nothing was kept, and says so', async () => {
  for (let n = 10; n < 30; n++) onServer(n)
  for (let n = 12; n < 20; n++) both(n)
  onPhone(1)
  server.cut = true
  const page = await start(phone, server)
  const { ids, total, missing } = await shown(page)
  expect(ids).toEqual([id(1), ...range(12, 20)])
  expect({ total, missing }).toEqual({ total: 9, missing: true })
  // Their pictures are there, also in the short list.
  const short = await unpackPhotos((await page.ask(SHORT)).body)
  expect(short.map((photo) => [photo.on_phone, photo.from_file])).toEqual([
    [true, false],
    ...Array(8).fill([false, true]),
  ])
  // Only what is nowhere else is called so.
  const { body } = await page.ask(LIST)
  expect(body.assets.map((asset: { on_phone: boolean }) => asset.on_phone)).toEqual([
    true,
    ...Array(4).fill(false),
  ])
  expect(body.assets[1].thumb_url).toContain('/_phone/')
  // And each of them opens.
  expect((await page.ask(`/v1/assets/${id(12)}`)).body).toMatchObject({ on_phone: false })

  server.cut = false
  const after = await shown(page)
  expect(after.ids).toEqual([id(1), ...range(10, 30)])
  expect(after).toMatchObject({ total: 21, missing: false })
})

it('says so if only the rest is missing', async () => {
  for (let n = 10; n < 30; n++) onServer(n)
  const { ask } = await start(phone, server)
  await ask(LIST)
  onPhone(1)
  onPhone(40)
  server.cut = true
  const { ids, missing } = await shown(await start(phone, server))
  expect(ids).toEqual([id(1), ...range(10, 15), id(40)])
  expect(missing).toBe(true)
})

it('names single photos that the phone has', async () => {
  both(1)
  onPhone(2)
  onServer(3)
  server.cut = true
  const { ask } = await start(phone, server)
  const filters = encodeURIComponent(JSON.stringify({ ids: numbers(1, 2, 3) }))
  const { body } = await ask(`/v1/image-hub/assets?mode=all&limit=3&filters=${filters}`)
  expect(body.assets.map((asset: { asset_id: string }) => asset.asset_id)).toEqual(numbers(1, 2))
  expect(body.server_missing).toBe(true)
})

it('filters what the phone has, and never answers what only the server knows', async () => {
  onPhone(1, { name: 'a.dng' })
  onPhone(2)
  onServer(3)
  server.cut = true
  const { ask } = await start(phone, server)
  const get = (filters: object) =>
    ask(`${LIST}&filters=${encodeURIComponent(JSON.stringify(filters))}`)
  const raw = await get({ types: ['RAW'] })
  expect(raw.body.assets.map((asset: { asset_id: string }) => asset.asset_id)).toEqual([id(1)])
  expect(raw.body).toMatchObject({ total: 1, server_missing: true })
  // No photo of the phone fits, which does not say that there is none.
  expect((await get({ types: ['VIDEO'] })).status).toBe(503)
  expect((await get({ search: 'lake' })).status).toBe(503)
})

it('shows projects and their photos, and says that the rest is missing', async () => {
  for (let n = 10; n < 15; n++) onServer(n)
  const page = await start(phone, server)
  both(10)
  onPhone(1)
  await page.lookAtGallery()
  phone.db
    .prepare(
      `INSERT OR IGNORE INTO inProjects (project, photo, addedAt)
       SELECT ?, id, taken FROM photos WHERE scope = 'server account'`
    )
    .run(P)
  phone.db.prepare('UPDATE projects SET confirmed = 1 WHERE id = ?').run(P)
  server.kept.clear()
  server.cut = true
  const { ask } = await start(phone, server)

  const { body: projects } = await ask('/v1/projects')
  expect(projects).toMatchObject([{ id: P, asset_count: 2, server_missing: true }])
  expect((await ask(`/v1/projects/${P}`)).body).toMatchObject({
    asset_count: 2,
    server_missing: true,
  })
  const { body: photos } = await ask(`/v1/projects/${P}/assets?sort=newest`)
  expect(photos.map((photo: { id: string }) => photo.id)).toEqual(numbers(1, 10))
  expect((await ask(`/v1/projects/${P}/assets/order?sort=newest`)).body).toEqual(numbers(1, 10))
  expect((await ask('/v1/image-hub/projects')).body).toMatchObject({
    server_missing: true,
    projects: [{ project_id: P, asset_count: 2 }],
  })

  // One that was made here is complete, as nobody else has it.
  await ask('/v1/projects', 'POST', { id: Q, title: 'On the way' })
  const { body: made } = await ask(`/v1/projects/${Q}`)
  expect(made.title).toBe('On the way')
  expect(made.server_missing).toBeUndefined()

  server.cut = false
  const [known] = (await ask('/v1/projects')).body.filter(({ id }: { id: string }) => id === P)
  expect(known.server_missing).toBeUndefined()
  expect(known.asset_count).toBe(6)
})

it.each([401, 403, 500, 503])('keeps an answer %i of the server as it is', async (status) => {
  onPhone(1)
  both(2)
  const { ask } = await start(phone, server)
  vi.stubGlobal('fetch', async (url: string) =>
    url.includes('/auth/me')
      ? new Response(JSON.stringify({ id: 'account' }))
      : new Response('{"detail":"No"}', { status })
  )
  for (const path of [LIST, SHORT, '/v1/projects', `/v1/projects/${P}`, `/v1/projects/${P}/assets`])
    expect([path, (await ask(path)).status]).toEqual([path, status])
  expect((await ask(`/v1/assets/${id(2)}`)).status).toBe(status)
})

it.each(['trashed', 'deleted'] as const)(
  'lets a photo go again that the server has %s',
  async (state) => {
    for (let n = 10; n < 13; n++) both(n)
    const page = await start(phone, server)
    expect((await shown(page)).ids).toEqual(range(10, 13))
    // In the browser at home. This phone has not heard of it.
    server.photos.get(id(11))!.state = state
    server.cut = true
    const away = await start(phone, server)
    expect((await shown(away)).ids).toEqual(range(10, 13))

    server.cut = false
    server.calls.length = 0
    for (const next of [away, await start(phone, server)]) {
      expect((await shown(next)).ids).toEqual([id(10), id(12)])
      await next.sendLibrary()
    }
    // Nothing brings it back: neither its file nor its place in a project.
    const sent = server.calls.filter(({ method }) => method !== 'GET')
    expect(JSON.stringify(sent)).not.toContain(id(11))
    expect(sent.filter(({ path }) => path !== '/v1/uploads/check')).toEqual([])
    expect(phone.rows('SELECT onServer FROM photos WHERE id = ?', id(11))).toEqual([
      { onServer: 1 },
    ])
  }
)

it('shows another account nothing of it', async () => {
  for (let n = 10; n < 30; n++) onServer(n)
  both(12)
  onPhone(1)
  await shown(await start(phone, server))
  server.cut = true
  phone.scope = 'server other'
  phone.rulesOf = 'account'
  const page = await start(phone, server, 'other', 'other@example.com')
  expect((await shown(page)).status).toBe(503)
  const texts = await Promise.all(
    [LIST, SHORT, '/v1/projects', `/v1/projects/${P}/assets`, '/v1/image-hub/projects'].map(
      async (path) => JSON.stringify((await page.ask(path)).body)
    )
  )
  for (const text of texts) for (const n of [1, 12]) expect(text).not.toContain(id(n))
  expect((await page.ask(`/v1/assets/${id(12)}`)).status).toBe(503)
})

it('says that the calendar is not complete', async () => {
  onPhone(1)
  onPhone(1 + 24 * 40)
  onServer(3)
  server.cut = true
  const { ask } = await start(phone, server)
  const { body } = await ask('/v1/image-hub/assets?mode=date&year=2026&limit=0')
  expect(body.server_missing).toBe(true)
  expect(body.buckets.map((bucket: { month: number }) => bucket.month)).toEqual([6, 5])
})
