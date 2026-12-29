import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'

const DAY = 86_400_000
const JUNE = Date.UTC(2026, 5, 10, 12)
const P = idOf('aaaa')
const Q = idOf('bbbb')
const [ONE, TWO, THREE] = ['1111', '2222', '3333'].map(idOf)

let phone: FakePhone
let server: FakeServer

let closeLast = async () => {}

/** The page as after a start of the app. */
async function start(account = 'account') {
  // Timers of the page before would still send something.
  await closeLast()
  server.account = account
  phone.forgetPage()
  vi.resetModules()
  const library = await import('../index')
  library.startLibrary()
  closeLast = library.closeLibrary
  const { send, NO_CONNECTION } = await import('../../api/send')
  const box = await import('../../saving/outbox')
  await library.openLibrary(account, 'me@example.com')
  await library.lookAtGallery()
  const ask = async (path: string, method = 'GET', body?: unknown) => {
    const answer = await send(path, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    })

    return {
      status: answer.status,
      body: answer.status === 204 ? null : ((await answer.json()) as any),
    }
  }
  return { ...library, ask, send, box, NO_CONNECTION }
}

beforeEach(() => {
  localStorage.clear()
  phone = new FakePhone()
  server = new FakeServer()
  server.project(P)
})
afterEach(async () => {
  await closeLast()
  phone.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const ruled = (id = 'camera', project = P, more = {}) => {
  phone.rules = [{ id, project, title: 'Trip', projectGone: false, ...more }]
}
const changes = (kind?: string) =>
  phone.rows<{ kind: string; photo: string; project: string }>(
    `SELECT kind, photo, project FROM changes ${kind ? `WHERE kind = '${kind}'` : ''} ORDER BY kind`
  )
const rate = (project: string, ids: string[], rating: number) =>
  [`/v1/projects/${project}/assets/interactions:apply`, 'POST', { asset_ids: ids, rating }] as const
const edit = (project: string, id: string, adjustments: object) =>
  [
    `/v1/projects/${project}/assets/quick-fix:batch`,
    'POST',
    { items: [{ asset_id: id, adjustments }] },
  ] as const
const GRAIN = { grain: { amount: 0.5 } }

describe('lists of server and phone', () => {
  const ids = (page: { body: { assets: { asset_id: string }[] } }) =>
    page.body.assets.map(({ asset_id }) => asset_id)

  /** Two of three photos are of the server. */
  function many(count: number) {
    const all: string[] = []
    for (let index = 0; index < count; index += 1) {
      const id = idOf((0x10000 + index).toString(16))
      const taken = JUNE - index * 3_600_000
      if (index % 3 === 1) phone.photo({ id, taken, rule: 'camera' })
      else server.photo(id, taken, { project: P, rating: index % 5 })
      all.push(id)
    }
    return all
  }

  it('gives each photo once, on pages across both', async () => {
    const all = many(60)
    const { ask } = await start()
    const found: string[] = []
    let cursor: string | null = '0'
    while (cursor !== null) {
      const page = await ask(`/v1/image-hub/assets?mode=all&limit=7&cursor=${cursor}`)
      expect(page.body.total).toBe(60)
      found.push(...ids(page))
      cursor = page.body.next_cursor
    }
    expect(found).toEqual(all)
  })

  it('gives the first page all of its photos of the server', async () => {
    many(60)
    const { ask } = await start()
    const { body } = await ask('/v1/image-hub/assets?mode=all&limit=5')
    const phones = body.assets.filter((asset: { on_phone?: boolean }) => asset.on_phone).length
    expect(body.assets.length - phones).toBe(5)
    // So the next one begins where it begins without the phone, and the app has kept that address.
    server.calls.length = 0
    const { body: next } = await ask(
      `/v1/image-hub/assets?mode=all&limit=5&cursor=${body.next_cursor}`
    )
    expect(server.asked('GET', /image-hub\/assets$/)).toHaveLength(1)
    expect(new Set([...body.assets, ...next.assets].map(({ asset_id }) => asset_id)).size).toBe(
      body.assets.length + next.assets.length
    )
  })

  it('finds a page in the middle without those before it', async () => {
    const all = many(60)
    const { ask } = await start()
    for (const offset of [1, 17, 40, 59])
      expect(ids(await ask(`/v1/image-hub/assets?mode=all&limit=5&cursor=${offset}`))).toEqual(
        all.slice(offset, offset + 5)
      )
    // Few questions, however many photos there are.
    expect(server.asked('GET', /image-hub\/assets$/).length).toBeLessThan(30)
  })

  it('has both in the short list of all photos', async () => {
    const all = many(60)
    ruled()
    const { ask } = await start()
    const bytes = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))
    for (const offset of [0, 25]) {
      const { body } = await ask(
        `/v1/image-hub/assets/compact?mode=all&cursor=${offset}&member_of=${P}`
      )
      expect(body).toMatchObject({ total: 60, count: 60 - offset })
      const ids = bytes(body.ids)
      const found = Array.from({ length: body.count }, (_, place) =>
        idOf(
          (ids[place * 16] * 65536 + ids[place * 16 + 1] * 256 + ids[place * 16 + 2])
            .toString(16)
            .padStart(6, '0') + '00'
        )
      )
      expect(found).toEqual(all.slice(offset).map((id) => idOf(id.slice(0, 8))))
      expect([...bytes(body.kinds)]).toEqual(
        all.slice(offset).map((_, index) => ((index + offset) % 3 === 1 ? 8 : 1))
      )
      expect([...new Uint32Array(bytes(body.members).buffer)]).toEqual(
        all.slice(offset).map((_, index) => index)
      )
    }
  })

  it('applies stars and dates to photos of the phone as well', async () => {
    const all = many(30)
    ruled()
    const { ask } = await start()
    await ask(...rate(P, [all[4], all[10]], 4))
    const filters = encodeURIComponent(JSON.stringify({ ratings: [4, 5] }))
    const page = await ask(`/v1/image-hub/assets?mode=all&limit=100&filters=${filters}`)
    expect(ids(page)).toEqual(
      all.filter((_, index) => [4, 10].includes(index) || (index % 3 !== 1 && index % 5 === 4))
    )
    expect(page.body.phone_left_out).toBeUndefined()
  })

  it('leaves out screenshots and documents of the phone, and keeps the rest', async () => {
    const [plain, screenshot] = [ONE, TWO]
    phone.photo({ id: plain, taken: JUNE, rule: 'camera' })
    phone.photo({ id: screenshot, taken: JUNE + DAY, rule: 'camera' })
    ruled()
    const { ask } = await start()
    phone.rows(`UPDATE photos SET kind = 'screenshot' WHERE id = '${screenshot}'`)
    const list = async (source: string) =>
      ids(
        await ask(
          `/v1/image-hub/assets?mode=all&filters=${encodeURIComponent(JSON.stringify({ source }))}`
        )
      )
    expect(await list('no-screenshots-or-documents')).toEqual([plain])
    expect(await list('phone:screenshot')).toEqual([screenshot])
  })

  it('says that a filter leaves out the photos of the phone', async () => {
    many(6)
    const { ask, needsServerFor } = await start()
    const filters = { cameras: ['X100'] }
    expect(needsServerFor(filters)).toBe(true)
    const page = await ask(
      `/v1/image-hub/assets?mode=all&filters=${encodeURIComponent(JSON.stringify(filters))}`
    )
    expect(page.body).toMatchObject({ total: 4, phone_left_out: true })
  })

  it('shows them in the project of their rule, marked and with pictures of the app', async () => {
    server.photo(ONE, JUNE, { project: P })
    phone.photo({ id: TWO, taken: JUNE + DAY, rule: 'camera' })
    ruled()
    const { ask } = await start()
    const { body } = await ask(`/v1/projects/${P}/assets?sort=newest`)
    expect(body.map(({ id }: { id: string }) => id)).toEqual([TWO, ONE])
    expect(body[0]).toMatchObject({
      on_phone: true,
      preview_url: `/_phone/library/${TWO}?size=2048`,
      rating: 0,
    })
    const [project] = (await ask('/v1/projects')).body
    expect(project).toMatchObject({ id: P, asset_count: 2 })
  })

  it('names what is new in an open project', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    ruled()
    const { ask, lookAtGallery } = await start()
    const path = `/v1/projects/${P}/assets/changes?sort=newest`
    const { until } = (await ask(path)).body
    expect((await ask(`${path}&since=${until}`)).body.items).toEqual([])
    phone.photo({ id: TWO, rule: 'camera' })
    await lookAtGallery()
    const { items, total } = (await ask(`${path}&since=${until}`)).body
    expect(items).toMatchObject([{ id: TWO, on_phone: true }])
    expect(total).toBe(2)
  })

  it('names photos that the phone knows already, and a changed rule puts into an open project', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    ruled('camera', null as never)
    const { ask, lookAtGallery } = await start()
    const path = `/v1/projects/${P}/assets/changes?sort=newest`
    const { until } = (await ask(path)).body
    ruled()
    await lookAtGallery()
    const { items, total, until: next } = (await ask(`${path}&since=${until}`)).body
    expect(items).toMatchObject([{ id: ONE, on_phone: true }])
    expect(total).toBe(1)
    // The next look finds nothing new, so the page loads nothing again.
    await lookAtGallery()
    expect((await ask(`${path}&since=${next}`)).body.items).toEqual([])
  })
})

describe('changes of photos of the phone', () => {
  beforeEach(() => {
    phone.photo({ id: ONE, rule: 'camera' })
    ruled()
  })

  it('are kept at once, also without a connection, and survive a restart', async () => {
    const first = await start()
    server.offline = true
    expect((await first.ask(...rate(P, [ONE], 5))).body.items).toMatchObject([{ rating: 5 }])
    await first.ask(...edit(P, ONE, GRAIN))
    server.offline = false

    const { ask, waitingChanges } = await start()
    const { body } = await ask(`/v1/assets/${ONE}?project_id=${P}`)
    expect(body).toMatchObject({
      rating: 5,
      on_phone: true,
      metadata_state: { edits: { quick_fix: GRAIN } },
    })
    expect(await waitingChanges()).toMatchObject([
      { photo: ONE, project: P, marks: true, edits: true, reason: 'upload' },
    ])
    expect(server.asked('POST', /interactions|quick-fix|device-changes/)).toEqual([])
  })

  it('follow after the original, into every project', async () => {
    server.project(Q, 'Album')
    const { ask, sendLibrary, waitingChanges, onSync } = await start()
    const events: unknown[] = []
    onSync((event) => events.push(event))
    const linked = await ask(`/v1/projects/${Q}/assets:link`, 'POST', { asset_ids: [ONE] })
    expect(linked.body).toMatchObject({ linked: 1, items: [{ id: ONE, on_phone: true }] })
    await ask(...rate(P, [ONE], 5))
    await ask(...rate(Q, [ONE], 2))
    await ask(...edit(Q, ONE, GRAIN))

    // The backup puts the photo into the project of its rule.
    server.photo(ONE, JUNE, { project: P })
    phone.uploaded(ONE)
    // Until the changes have arrived, nothing goes back.
    expect((await ask(`/v1/projects/${Q}/assets?sort=newest`)).body).toMatchObject([{ rating: 2 }])
    expect(await sendLibrary()).toBe(true)
    expect(server.marks(P, ONE)).toMatchObject({ rating: 5, edits: null })
    expect(server.marks(Q, ONE)).toMatchObject({ rating: 2, edits: { quick_fix: GRAIN } })
    expect(await waitingChanges()).toEqual([])
    expect(changes()).toEqual([])
    expect(events).toContainEqual({ type: 'saved', projectId: Q, assetIds: [ONE] })
  })

  it('are shown although the phone does not know yet that the upload has ended', async () => {
    const { ask } = await start()
    await ask(...rate(P, [ONE], 5))
    await ask(...edit(P, ONE, GRAIN))
    // The server has the photo, but its answer to the phone was lost.
    server.photo(ONE, JUNE, { project: P })
    const shown = { id: ONE, rating: 5, metadata_state: { edits: { quick_fix: GRAIN } } }
    const { body } = await ask(`/v1/projects/${P}/assets?sort=newest`)
    expect(body).toHaveLength(1)
    expect(body).toMatchObject([shown])
    expect(await ask(`/v1/assets/${ONE}?project_id=${P}`)).toMatchObject({
      body: { rating: 5, metadata_state: { edits: { quick_fix: GRAIN } } },
    })
    const page = await ask(`/v1/image-hub/assets?limit=10&project_id=${P}`)
    expect(page.body.assets).toMatchObject([{ asset_id: ONE, rating: 5 }])
  })

  it('go to the photo that counts if the server had the file from a computer', async () => {
    const { ask, box, onPhotoId, sendLibrary } = await start()
    const seen: unknown[] = []
    onPhotoId((change) => seen.push(change))
    const { body } = await ask(`/v1/projects/${P}/assets?sort=newest`)
    box.noteServerPhotos(P, body)
    await ask(...rate(P, [ONE], 3))
    server.photo(TWO, JUNE, { project: P, sha: `sha-${ONE}` })
    phone.uploaded(ONE, TWO)
    // The page has not followed yet.
    await ask(...rate(P, [ONE], 4))
    await vi.waitFor(() => expect(seen).toEqual([{ from: ONE, to: TWO }]))
    box.queueMarks(P, [TWO], { rating: 5 })
    expect(await box.sendNow()).toBe(true)
    expect(await sendLibrary()).toBe(true)
    expect(server.marks(P, TWO)?.rating).toBe(5)
    expect(JSON.stringify(phone.rows('SELECT photo FROM changes'))).not.toContain(ONE)
    expect(JSON.stringify(server.calls)).not.toContain(ONE)
  })

  it('wait if the project was deleted, and go to the next project of the photo', async () => {
    const { ask, sendLibrary, waitingChanges } = await start()
    await ask('/v1/projects')
    await ask(...rate(P, [ONE], 5))
    server.projects.delete(P)
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    await ask('/v1/projects')
    await sendLibrary()
    expect(await waitingChanges()).toMatchObject([{ photo: ONE, reason: 'project-gone' }])

    server.project(Q, 'New')
    await ask(`/v1/projects/${Q}/assets:link`, 'POST', { asset_ids: [ONE] })
    await sendLibrary()
    expect(server.marks(Q, ONE)?.rating).toBe(5)
    expect(changes()).toEqual([])
  })

  it('are not dropped by "gone": the checksum names the photo that counts', async () => {
    const { ask, sendLibrary } = await start()
    await ask(...rate(P, [ONE], 5))
    // The server has merged it with another file of the same picture.
    server.photo(TWO, JUNE, { project: P, sha: `sha-${ONE}` })
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.asked('POST', /uploads\/check/)[0].body).toEqual({ checksums: [`sha-${ONE}`] })
    expect(server.marks(P, TWO)?.rating).toBe(5)
    expect(changes()).toEqual([])
  })

  it('stay if somebody has taken the photo out of the project or deleted it', async () => {
    const { ask, sendLibrary, waitingChanges, photosInState, dropChanges } = await start()
    await ask(...rate(P, [ONE], 5))
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    await sendLibrary()
    expect(await waitingChanges()).toMatchObject([{ reason: 'not-in-project' }])

    server.photos.get(ONE)!.state = 'trashed'
    phone.uploaded(ONE, ONE, 'trashed', false)
    expect(await waitingChanges()).toMatchObject([{ reason: 'trashed' }])
    expect(await photosInState('trashed')).toMatchObject([{ id: ONE, changed: true }])
    expect((await ask(`/v1/projects/${P}/assets?sort=newest`)).body).toEqual([])
    await dropChanges([ONE])
    expect(changes()).toEqual([])
  })

  it('tell the server that no edits follow, without replacing those that it has', async () => {
    const { ask, sendLibrary } = await start()
    await ask(...edit(P, ONE, GRAIN))
    await ask(...edit(P, ONE, {}))
    // Kotlin has read the row while there were edits.
    server.photo(ONE, JUNE, { project: P, edits: { quick_fix: { texture: 1 } } })
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.asked('POST', /quick-fix/)).toHaveLength(1)
    expect(server.marks(P, ONE)?.edits).toEqual({ quick_fix: { texture: 1 } })
    expect(changes()).toEqual([])
  })

  it('can be dropped by the user, and the server hears that no edits follow', async () => {
    const { ask, sendLibrary, dropChanges } = await start()
    await ask(...rate(P, [ONE], 5))
    await ask(...edit(P, ONE, GRAIN))
    await dropChanges([ONE])
    expect((await ask(`/v1/assets/${ONE}?project_id=${P}`)).body).toMatchObject({ rating: 0 })
    expect(changes()).toEqual([{ kind: 'phone-edits', photo: ONE, project: P }])
    server.photo(ONE, JUNE, { project: P })
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.asked('POST', /quick-fix/)).toHaveLength(1)
    expect(server.marks(P, ONE)).toMatchObject({ rating: 0, edits: { quick_fix: {} } })
    expect(changes()).toEqual([])
  })

  it('stay with a photo that is gone from the gallery, and come back with it', async () => {
    const { ask, photosInState } = await start()
    await ask(...rate(P, [ONE], 5))
    const state = (now: string) => phone.db.prepare('UPDATE photos SET state = ?').run(now)
    state('gone')
    expect((await ask(`/v1/projects/${P}/assets?sort=newest`)).body).toEqual([])
    expect(await photosInState('gone')).toMatchObject([{ id: ONE, changed: true }])
    // Moved to another folder, and found again there.
    state('here')
    expect((await ask(`/v1/projects/${P}/assets?sort=newest`)).body).toMatchObject([{ rating: 5 }])
  })

  it('keep versions of the edits until the server has the photo', async () => {
    const { ask, sendLibrary } = await start()
    const path = `/v1/projects/${P}/assets/${ONE}/versions`
    const { body } = await ask(path, 'PUT', { name: ' Warm  one', adjustments: GRAIN })
    expect(body).toMatchObject({ name: 'Warm one', adjustments: GRAIN })
    expect((await ask(path)).body).toEqual([body])
    server.photo(ONE, JUNE, { project: P })
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.versions).toEqual([{ photo: ONE, name: 'Warm one' }])
    expect(changes()).toEqual([])
  })
})

describe('changes of the outbox', () => {
  it('of photos of the phone do not wait for a connection', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    server.photo(TWO, JUNE, { project: P })
    ruled()
    const { ask, box } = await start()
    box.noteServerPhotos(P, (await ask(`/v1/projects/${P}/assets?sort=newest`)).body)
    server.offline = true
    box.queueMarks(P, [TWO], { rating: 2 })
    expect(await box.sendNow()).toBe(false)
    box.queueMarks(P, [ONE], { rating: 4 })
    await box.sendNow()
    expect(box.outboxState().waiting).toBe(1)
    expect(phone.rows('SELECT rating FROM inProjects')).toEqual([{ rating: 4 }])
    await vi.waitFor(
      () => expect(changes().map(({ kind }) => kind)).toEqual(['marks', 'phone-marks']),
      5000
    )
  })

  it('are not dropped if the server says "gone" about a photo of the library', async () => {
    phone.photo({ id: ONE, onServer: true })
    const { ask, sendLibrary, waitingChanges } = await start()
    const time = new Date().toISOString()
    const marks = { changed_at: time, base: { rating: 0 }, now: { rating: 4 } }
    const photos = [{ project_id: P, asset_id: ONE, marks }]
    const { body } = await ask('/v1/device-changes', 'POST', {
      device: 'Phone',
      sent_at: time,
      photos,
    })
    expect(body).toEqual([{ project_id: P, asset_id: ONE, result: 'saved', version: null }])
    server.photo(TWO, JUNE, { project: P, sha: `sha-${ONE}` })
    await sendLibrary()
    expect(server.marks(P, TWO)?.rating).toBe(4)
    expect(await waitingChanges()).toEqual([])
  })
})

describe('projects of the phone', () => {
  it.each([
    ['without a connection', 'offline'],
    ['if the app says that the server does not answer', 'away'],
  ] as const)('are made %s, and follow with their ID', async (_, state) => {
    phone.photo({ id: ONE })
    const { ask, sendLibrary } = await start()
    server[state] = true
    const { status, body } = await ask('/v1/projects', 'POST', { title: 'Hike' })
    expect(status).toBe(201)
    await ask(`/v1/projects/${body.id}`, 'PATCH', { title: 'Long hike' })
    await ask(`/v1/projects/${body.id}/assets:link`, 'POST', { asset_ids: [ONE] })
    expect((await ask(`/v1/projects/${body.id}`)).body).toMatchObject({
      title: 'Long hike',
      asset_count: 1,
      preview_images: [{ asset_id: ONE }],
    })
    expect((await ask(`/v1/projects/${body.id}/stacks`)).body).toEqual([])
    server[state] = false
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.projects.get(body.id)?.title).toBe('Long hike')
    expect([...server.projects.get(body.id)!.photos.keys()]).toEqual([ONE])
    expect(changes()).toEqual([])
  })

  it('are only made here if there is no connection', async () => {
    const { ask } = await start()
    await ask('/v1/projects', 'POST', { title: 'Hike' })
    expect(phone.rows('SELECT * FROM projects')).toEqual([])
  })
})

describe('what only a server can do', () => {
  it('has one clear answer for photos of the phone, and stays as it is for all others', async () => {
    phone.photo({ id: ONE })
    server.photo(TWO, JUNE, { project: P })
    const { ask, canDo, needsServerError } = await start()
    const { status, body } = await ask(`/v1/assets/${ONE}/region`, 'POST', { x: 0 })
    expect(status).toBe(501)
    expect(needsServerError({ status })).toBe(true)
    expect(body.detail).toMatch(/needs your server/)
    expect(server.asked('POST', /region/)).toEqual([])
    expect((await ask(`/v1/assets/${TWO}/region`, 'POST', { x: 0 })).status).toBe(404)
    expect([canDo('auto', { on_phone: true }), canDo('auto', {})]).toEqual([false, true])
    expect(
      (await ask(`/v1/projects/${P}/assets/suggested-adjustments`, 'POST', { asset_ids: [ONE] }))
        .body
    ).toEqual({})
  })
})

describe('whose library it is', () => {
  it('shows nothing of another account', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    ruled()
    const first = await start()
    await first.ask(...rate(P, [ONE], 5))

    phone.scope = 'server other'
    server.projects.clear()
    phone.rules = []
    const { ask, waitingChanges, otherLibraries, isLibraryOpen } = await start('other')
    expect(isLibraryOpen()).toBe(true)
    expect((await ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
    expect((await ask('/v1/projects')).body).toEqual([])
    expect((await ask(`/v1/assets/${ONE}`)).status).toBe(404)
    expect((await ask(...rate(P, [ONE], 1))).status).toBe(404)
    expect(await waitingChanges()).toEqual([])
    // Somebody else on this server, who is not even named.
    expect(await otherLibraries()).toEqual([])
    expect(phone.rows('SELECT rating FROM inProjects')).toEqual([{ rating: 5 }])
  })

  it('stays closed if the app belongs to another account than the page', async () => {
    phone.photo({ id: ONE })
    const { ask, isLibraryOpen } = await start('somebody')
    expect(isLibraryOpen()).toBe(false)
    expect((await ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
  })

  it('is empty after a logout', async () => {
    phone.photo({ id: ONE })
    const { ask, closeLibrary } = await start()
    expect((await ask('/v1/image-hub/assets?mode=all')).body.total).toBe(1)
    await closeLibrary()
    expect((await ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
  })

  it('sends nothing more after a logout, as somebody else may be logged in', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    ruled()
    server.project(Q)
    const { ask, closeLibrary, sendLibrary } = await start()
    await ask(`/v1/projects/${Q}/assets:link`, 'POST', { asset_ids: [ONE] })
    await ask(...rate(Q, [ONE], 5))
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    const real = fetch
    // The first one may be asked again before it goes on.
    let goOn: (() => void) | undefined
    const mayGoOn = new Promise<void>((done) => (goOn = done))
    let waits = false
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (/assets:link/.test(url)) {
        waits = true
        await mayGoOn
      }
      return real(url, init)
    })
    const sending = sendLibrary()
    await vi.waitFor(() => expect(waits).toBe(true))
    await closeLibrary()
    goOn!()
    await sending
    expect(server.asked('POST', /device-changes/)).toEqual([])
    expect(changes('phone-marks')).toHaveLength(1)
  })

  it('is taken over from another server with new IDs, and the old one stays', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    ruled()
    const first = await start()
    await first.ask(...rate(P, [ONE], 5))
    await first.ask(...edit(P, ONE, GRAIN))
    const before = phone.rows("SELECT * FROM photos WHERE scope = 'server account'")

    phone.scope = 'second account'
    phone.rules = []
    server.projects.clear()
    const { ask, otherLibraries, takeOverLibrary, sendLibrary } = await start()
    expect((await ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
    const [other] = await otherLibraries()
    expect(other).toMatchObject({ server: 'server', photos: 1, changed: 1 })
    await takeOverLibrary(other.scope)
    const [item] = (await ask('/v1/image-hub/assets?mode=all')).body.assets
    expect(item).toMatchObject({ on_phone: true, rating: 5 })
    expect(item.asset_id).not.toBe(ONE)
    const [{ project_id }] = item.projects
    expect(project_id).not.toBe(P)
    expect(phone.rows("SELECT * FROM photos WHERE scope = 'server account'")).toEqual(before)

    server.photo(item.asset_id, JUNE)
    phone.uploaded(item.asset_id)
    await sendLibrary()
    expect(server.marks(project_id, item.asset_id)).toMatchObject({
      rating: 5,
      edits: { quick_fix: GRAIN },
    })
    expect(phone.rows("SELECT * FROM facts WHERE name LIKE 'take%'")).toEqual([])
  })

  it('keeps its IDs if it began without a server', async () => {
    phone.photo({ id: ONE, scope: '' })
    phone.db.exec(
      `INSERT INTO projects (id, scope, title, createdAt) VALUES ('${P}', '', 'Phone', 1)`
    )
    const { ask, otherLibraries, takeOverLibrary } = await start()
    expect(await otherLibraries()).toMatchObject([{ scope: '', server: '', photos: 1 }])
    await takeOverLibrary('')
    expect((await ask(`/v1/assets/${ONE}`)).body).toMatchObject({ id: ONE, on_phone: true })
    expect(await otherLibraries()).toEqual([])
  })

  it('is not offered if it has nothing but photos, which nobody has to have put there', async () => {
    phone.photo({ id: ONE, scope: '' })
    const { otherLibraries, takeOverLibrary } = await start()
    expect(await otherLibraries()).toEqual([])
    await expect(takeOverLibrary('')).rejects.toThrow()
    expect(phone.rows("SELECT id FROM photos WHERE scope = ''")).toHaveLength(1)
  })
})

describe('changes that wait', () => {
  const KEY = 'arciva:unsaved:account:old'
  const old = [{ kind: 'marks', projectId: P, assetId: TWO, at: 5, marks: { rating: 4 } }]

  it('move from the browser into the file of the app', async () => {
    server.photo(TWO, JUNE, { project: P })
    server.offline = true
    localStorage.setItem(KEY, JSON.stringify(old))
    const { box } = await start()
    expect(localStorage).toHaveLength(0)
    expect(changes('marks')).toEqual([{ kind: 'marks', photo: TWO, project: P }])
    expect(box.waitingMarks(P, TWO)).toEqual({ rating: 4 })
    box.queueMarks(P, [TWO], { rating: 3 })
    await vi.waitFor(() =>
      expect(
        phone.rows<{ dataJson: string }>('SELECT dataJson FROM changes')[0].dataJson
      ).toContain('3')
    )

    server.offline = false
    const next = await start()
    await vi.waitFor(() => expect(server.marks(P, TWO)?.rating).toBe(3))
    await vi.waitFor(() => expect(changes()).toEqual([]), 3000)
    expect(next.box.outboxState().waiting).toBe(0)
  })

  it('stay in the browser if the file of the app is full', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem(KEY, JSON.stringify(old))
    server.offline = true
    const app = await start()
    phone.failure = Object.assign(new Error('full'), { code: 'full' })
    app.box.queueMarks(P, [THREE], { rating: 1 })
    await vi.waitFor(() => expect(localStorage).toHaveLength(1))
    phone.failure = null
    const next = await start()
    expect(localStorage).toHaveLength(0)
    expect(next.box.waitingMarks(P, THREE)).toEqual({ rating: 1 })
    expect(changes('marks')).toHaveLength(2)
  })

  it('are put together if the file of the app could not be read once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    server.photo(TWO, JUNE, { project: P })
    server.offline = true
    const first = await start()
    first.box.noteServerPhotos(P, [{ id: TWO, rating: 1 }] as never)
    first.box.queueMarks(P, [TWO], { rating: 5 })
    await vi.waitFor(() => expect(changes('marks')).toHaveLength(1))
    phone.failure = Object.assign(new Error('storage'), { code: 'storage' })
    const second = await start().catch(() => null)
    const box = second?.box ?? (await import('../../saving/outbox'))
    box.queueMarks(P, [TWO], { picked: true })
    phone.failure = null
    const third = await start()
    expect(third.box.waitingMarks(P, TWO)).toEqual({ rating: 5, picked: true, rejected: false })
    const rows = phone.rows<{ dataJson: string }>('SELECT dataJson FROM changes')
    expect(rows.map(({ dataJson }) => JSON.parse(dataJson))).toMatchObject([
      { marks: { rating: 5, picked: true }, base: { rating: 1 } },
    ])
  })

  it('are put together if two photos have become one', async () => {
    server.offline = true
    const insert = phone.db.prepare(
      "INSERT INTO changes (id, scope, kind, project, photo, dataJson, at) VALUES (?, 'server account', 'marks', ?, ?, ?, ?)"
    )
    insert.run('1', P, TWO, JSON.stringify({ marks: { rating: 5 } }), 10)
    insert.run('2', P, TWO, JSON.stringify({ marks: { picked: true } }), 20)
    const { box } = await start()
    expect(box.waitingMarks(P, TWO)).toEqual({ rating: 5, picked: true, rejected: false })
    expect(changes('marks')).toHaveLength(1)
  })

  it('belong to their account', async () => {
    server.offline = true
    localStorage.setItem(KEY, JSON.stringify(old))
    await start()
    phone.scope = 'server other'
    const { box } = await start('other')
    expect(box.waitingMarks(P, TWO)).toBeNull()
    expect(changes('marks')).toHaveLength(1)
  })
})

describe('without the plugin', () => {
  it('changes nothing in a browser or in an app that is older', async () => {
    phone.photo({ id: ONE })
    phone.remove()
    const { ask, isLibraryOpen, box } = await start()
    expect(isLibraryOpen()).toBe(false)
    expect((await ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
    server.offline = true
    await box.openOutbox('account')
    box.queueMarks(P, [TWO], { rating: 3 })
    expect(localStorage).toHaveLength(1)
  })
})
