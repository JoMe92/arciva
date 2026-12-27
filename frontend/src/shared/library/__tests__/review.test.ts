import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'
import { edit, GRAIN, JUNE, loadPage, mark, ONE, P, Q, ruleFor, start, TWO } from './start'

/** Changes that must not get lost on ways that are rarely taken. */

let phone: FakePhone
let server: FakeServer
beforeEach(() => {
  localStorage.clear()
  phone = new FakePhone()
  server = new FakeServer()
})
afterEach(() => {
  vi.useRealTimers()
  phone.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const changes = () =>
  phone.rows<{ kind: string; photo: string | null; project: string }>(
    'SELECT kind, photo, project FROM changes ORDER BY kind, project'
  )
const goneProjects = () =>
  phone.rows<{ id: string }>('SELECT id FROM projects WHERE gone = 1').map(({ id }) => id)
const linkTo = (project: string, ids: string[]) =>
  [`/v1/projects/${project}/assets:link`, 'POST', { asset_ids: ids }] as const
const later = (minutes: number) =>
  vi.spyOn(Date, 'now').mockReturnValue(new Date().getTime() + minutes * 60_000)

describe('a project that was made without a connection', () => {
  const makeOffline = async () => {
    const page = await start(phone, server)
    server.offline = true
    const body = { title: 'Alps', client: 'Ada', note: 'Bring tea' }
    const { id } = (await page.ask('/v1/projects', 'POST', body)).body
    server.offline = false
    return { page, id: id as string }
  }

  it('is sent with all of its values, also if the backup has not found it', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    const { page, id } = await makeOffline()
    phone.rules = [ruleFor(id, { projectGone: true })]
    await page.lookAtGallery()
    expect(goneProjects()).toEqual([])
    expect(server.projects.get(id)).toMatchObject({
      title: 'Alps',
      data: { client: 'Ada', note: 'Bring tea' },
    })
    expect(changes()).toEqual([])
  })

  it('is known as such until the server has it', async () => {
    const { page, id } = await makeOffline()
    expect(await page.isProjectOnServer(id)).toBe(false)
    await page.sendLibrary()
    expect(await page.isProjectOnServer(id)).toBe(true)
    expect(await page.isProjectOnServer(Q)).toBe(true)
  })

  it('stays deleted if it was on the server', async () => {
    const { page, id } = await makeOffline()
    await page.sendLibrary()
    server.projects.delete(id)
    phone.rules = [ruleFor(id, { projectGone: true })]
    await page.lookAtGallery()
    expect(goneProjects()).toEqual([id])
    expect(server.projects.has(id)).toBe(false)
  })
})

describe('photos put by hand into the project of a rule that the server does not have', () => {
  const many = Array.from({ length: 40 }, (_, index) => idOf((0x20000 + index).toString(16)))

  it('arrive with few requests, and nobody hears that they were taken out', async () => {
    for (const id of many) phone.photo({ id })
    phone.rules = [ruleFor(P, { title: 'Everyday' })]
    const { ask, sendLibrary, waitingChanges } = await start(phone, server)
    expect((await ask(...linkTo(P, many))).status).toBe(200)
    for (const id of many) server.photo(id, JUNE)
    phone.db.exec('UPDATE photos SET onServer = 1')
    const before = server.calls.length
    await sendLibrary()
    expect(server.calls.length - before).toBeLessThan(6)
    expect(server.projects.get(P)).toMatchObject({ title: 'Everyday' })
    expect(server.projects.get(P)!.photos.size).toBe(many.length)
    expect(await waitingChanges()).toEqual([])
  })

  it('also if the server has the photos already', async () => {
    phone.photo({ id: ONE, onServer: true })
    server.photo(ONE, JUNE)
    phone.rules = [ruleFor(P, { title: 'Everyday' })]
    const { ask } = await start(phone, server)
    expect((await ask(...linkTo(P, [ONE]))).status).toBe(200)
    expect(server.marks(P, ONE)).toBeDefined()
  })

  it('wait without a reason that is wrong if the project cannot be made', async () => {
    for (const id of many) phone.photo({ id })
    phone.rules = [ruleFor(P, { title: 'Everyday' })]
    const { ask, sendLibrary, waitingChanges } = await start(phone, server)
    await ask(...linkTo(P, many))
    phone.db.exec("DELETE FROM changes WHERE kind = 'project'")
    for (const id of many) server.photo(id, JUNE)
    phone.db.exec('UPDATE photos SET onServer = 1')
    const before = server.calls.length
    await sendLibrary()
    expect(server.calls.length - before).toBeLessThan(6)
    const reasons = new Set((await waitingChanges()).map(({ reason }) => reason))
    expect([...reasons]).toEqual(['connection'])
  })
})

describe('marks that move', () => {
  it('to a project with marks of its own are sent as well', async () => {
    server.project(P)
    server.project(Q, 'New')
    phone.photo({ id: ONE })
    const { ask, sendLibrary } = await start(phone, server)
    await ask(...linkTo(P, [ONE]))
    await ask(...linkTo(Q, [ONE]))
    await ask(...mark(P, [ONE], { rating: 5 }))
    await ask(...mark(Q, [ONE], { picked: true }))
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    server.projects.delete(P)
    await ask('/v1/projects')
    await sendLibrary()
    expect(server.marks(Q, ONE)).toMatchObject({ rating: 5, flag: 'picked' })
    expect(changes()).toEqual([])
  })

  it('follow at once when the server says that their project is gone', async () => {
    server.project(P)
    server.project(Q, 'New')
    phone.photo({ id: ONE })
    const { ask, sendLibrary } = await start(phone, server)
    await ask('/v1/projects')
    await ask(...linkTo(P, [ONE]))
    await ask(...linkTo(Q, [ONE]))
    await ask(...mark(P, [ONE], { rating: 5 }))
    await ask(...mark(Q, [ONE], { picked: true }))
    await ask('/v1/projects')
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    server.projects.delete(P)
    await sendLibrary()
    expect(server.marks(Q, ONE)).toMatchObject({ rating: 5, flag: 'picked' })
    expect(changes()).toEqual([])
  })

  it('do not replace what the new project says itself, nor make it newer', async () => {
    server.project(P)
    server.project(Q, 'New')
    phone.photo({ id: ONE })
    const { ask, sendLibrary } = await start(phone, server)
    await ask(...linkTo(P, [ONE]))
    await ask(...linkTo(Q, [ONE]))
    await ask(...mark(Q, [ONE], { rating: 2 }))
    later(5)
    await ask(...mark(P, [ONE], { rating: 5, color_label: 'Red' }))
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    server.projects.delete(P)
    await ask('/v1/projects')
    await sendLibrary()
    expect(server.marks(Q, ONE)).toMatchObject({ rating: 2, color_label: 'Red' })
    const sent = server
      .asked('POST', /device-changes/)
      .flatMap(({ body }) => body.photos as { marks: { now: object } }[])
      .map(({ marks }) => marks.now)
    expect(sent).toEqual([{ rating: 2 }, { color_label: 'Red' }])
  })

  it('to the new content of a file with marks of its own are sent as well', async () => {
    server.project(P)
    phone.photo({ id: ONE })
    phone.photo({ id: TWO })
    const { ask, settleReplaced, sendLibrary } = await start(phone, server)
    await ask(...linkTo(P, [ONE, TWO]))
    await ask(...mark(P, [ONE], { rating: 5, color_label: 'Red' }))
    await ask(...mark(P, [TWO], { picked: true, color_label: 'Blue' }))
    phone.db.prepare("UPDATE photos SET state = 'old', replacedBy = ? WHERE id = ?").run(TWO, ONE)
    await settleReplaced([ONE], true)
    server.photo(TWO, JUNE)
    phone.uploaded(TWO)
    await sendLibrary()
    expect(server.marks(P, TWO)).toMatchObject({ rating: 5, flag: 'picked', color_label: 'Blue' })
    expect(changes()).toEqual([])
  })
})

describe('a photo that has arrived, and whose changes still wait', () => {
  const MASK = { layers: [{ mask: { image: 'abc' } }] }
  const waits = async () => {
    server.project(P)
    phone.photo({ id: ONE })
    const page = await start(phone, server)
    await page.ask(...linkTo(P, [ONE]))
    await page.ask(...mark(P, [ONE], { rating: 5 }))
    server.photo(ONE, JUNE)
    phone.uploaded(ONE)
    return page
  }

  it('gets edits with a mask after them', async () => {
    const { ask, sendLibrary } = await waits()
    expect((await ask(...edit(P, ONE, MASK))).status).toBe(503)
    const version = { name: 'Sky', adjustments: MASK }
    const versions = `/v1/projects/${P}/assets/${ONE}/versions`
    expect((await ask(versions, 'PUT', version)).status).toBe(503)
    const photos = [
      {
        project_id: P,
        asset_id: ONE,
        edits: { changed_at: new Date().toISOString(), base: null, now: MASK, turn: 0 },
      },
    ]
    expect((await ask('/v1/device-changes', 'POST', { photos })).status).toBe(503)
    await sendLibrary()
    expect((await ask(...edit(P, ONE, MASK))).status).toBe(200)
    expect(server.marks(P, ONE)).toMatchObject({ rating: 5, edits: { quick_fix: MASK } })
  })

  it('does not wait for something that never arrives', async () => {
    const { ask, sendLibrary, waitingChanges } = await waits()
    // Somebody has taken it out of the project again.
    phone.db.exec("DELETE FROM changes WHERE kind = 'link'")
    await sendLibrary()
    expect(await waitingChanges()).toMatchObject([{ reason: 'not-in-project' }])
    const { status, body } = await ask(...edit(P, ONE, MASK))
    expect(status).toBe(200)
    expect(body.refused).toHaveLength(1)
  })
})

it('sends during a fast backup as well', async () => {
  server.project(P)
  phone.photo({ id: ONE })
  const { ask } = await start(phone, server)
  await ask(...linkTo(P, [ONE]))
  await ask(...mark(P, [ONE], { rating: 5 }))
  server.photo(ONE, JUNE)
  phone.uploaded(ONE)
  vi.useFakeTimers()
  for (let second = 0; second < 30 && !server.marks(P, ONE)?.rating; second++) {
    phone.tell('changed')
    await vi.advanceTimersByTimeAsync(1_000)
  }
  expect(server.marks(P, ONE)?.rating).toBe(5)
})

describe('another account that the server names after the start', () => {
  /** The app starts with the account of last time, and somebody else has logged in meanwhile. */
  const someoneElse = async () => {
    server.project(P)
    phone.photo({ id: ONE, onServer: true })
    const first = await start(phone, server)
    await first.ask('/v1/projects')
    phone.db.exec(
      `INSERT OR IGNORE INTO projects (id, scope, title, confirmed, gone)
       VALUES ('${P}', 'server account', 'Trip', 1, 0)`
    )
    server.offline = true
    first.box.queueMarks(P, [TWO], { rating: 5 })
    await vi.waitFor(() => expect(changes()).toHaveLength(1))
    const page = await loadPage(phone)
    await page.openLibrary('account')
    await page.box.sendNow()
    server.offline = false
    server.account = 'other'
    server.projects.clear()
    server.calls.length = 0
    return page
  }

  it('sends nothing of the first one, which keeps its changes', async () => {
    const page = await someoneElse()
    phone.scope = 'server other'
    const real = (window as any).Capacitor
    const native = real.nativePromise
    // The timer of the outbox fires while the library of the new account opens.
    let opened = false
    real.nativePromise = async (plugin: string, method: string, options: any) => {
      const answer = await native(plugin, method, options)
      if (method === 'loginMark' && !opened) {
        opened = true
        await page.box.sendNow()
      }
      return answer
    }
    await page.openLibrary('other', 'other@example.com')
    expect(opened).toBe(true)
    expect(server.calls.filter(({ method }) => method !== 'GET')).toEqual([])
    expect(changes()).toEqual([{ kind: 'marks', photo: TWO, project: P }])
  })

  it('deletes no project of the first one with its own list', async () => {
    const page = await someoneElse()
    expect((await page.ask('/v1/projects')).body).toEqual([])
    expect((await page.ask(`/v1/projects/${P}`)).status).toBe(404)
    await page.sendLibrary()
    expect(goneProjects()).toEqual([])
  })
})

describe('versions that wait', () => {
  const versions = `/v1/projects/${P}/assets/${ONE}/versions`
  const waits = async () => {
    server.project(P)
    phone.photo({ id: ONE })
    const page = await start(phone, server)
    await page.ask(...linkTo(P, [ONE]))
    await page.ask(versions, 'PUT', { name: 'Soft', adjustments: { texture: 1 } })
    server.photo(ONE, JUNE, { project: P })
    phone.uploaded(ONE)
    phone.db.exec("DELETE FROM changes WHERE kind = 'link'")
    return page
  }

  it('do not replace a newer one with the same name', async () => {
    const { ask, sendLibrary } = await waits()
    await ask(versions, 'PUT', { name: 'Soft', adjustments: { texture: 2 } })
    await sendLibrary()
    expect(server.asked('PUT', /versions/).at(-1)!.body).toEqual({
      name: 'Soft',
      adjustments: { texture: 2 },
    })
    expect(changes()).toEqual([])
  })

  it('are not sent again and again if the server refuses them', async () => {
    const { sendLibrary, waitingChanges } = await waits()
    const real = fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      /versions/.test(url)
        ? (server.calls.push({ method: 'PUT', path: url, body: {} }),
          new Response('{}', { status: 422 }))
        : real(url, init)
    )
    await sendLibrary()
    await sendLibrary()
    expect(server.asked('PUT', /versions/)).toHaveLength(1)
    expect(await waitingChanges()).toMatchObject([{ photo: ONE, reason: 'refused' }])
  })
})

it('keeps edits that go back to those on the phone if the server says "gone"', async () => {
  server.project(P)
  server.photo(ONE, JUNE)
  phone.photo({ id: ONE, onServer: true })
  const { ask } = await start(phone, server)
  phone.db.exec(
    `INSERT INTO projects (id, scope, title, confirmed, gone) VALUES ('${P}', 'server account', 'Trip', 1, 0)`
  )
  phone.db
    .prepare(
      'INSERT INTO inProjects (project, photo, editsJson, addedAt, updatedAt) VALUES (?, ?, ?, 1, 1)'
    )
    .run(P, ONE, JSON.stringify({ quick_fix: GRAIN }))
  const edits = {
    changed_at: new Date().toISOString(),
    base: { texture: 3 },
    now: GRAIN,
    turn: 0,
  }
  const photos = [{ project_id: P, asset_id: ONE, edits }]
  await ask('/v1/device-changes', 'POST', { photos })
  expect(changes().map(({ kind }) => kind)).toContain('phone-edits')
})

it('does not wait for the new ID of a photo that was settled', async () => {
  server.project(P)
  phone.photo({ id: ONE })
  phone.photo({ id: TWO })
  const { ask, settleReplaced } = await start(phone, server)
  await ask(...linkTo(P, [ONE]))
  await ask(...mark(P, [ONE], { rating: 5 }))
  await ask(`/v1/projects/${P}/assets`)
  phone.db.prepare("UPDATE photos SET state = 'old', replacedBy = ? WHERE id = ?").run(TWO, ONE)
  await settleReplaced([ONE], true)
  expect((await ask(...mark(P, [ONE], { rating: 1 }))).status).toBe(404)
})

describe('a photo that was shown twice', () => {
  it('brings its stars, edits and projects to the photo of the server', async () => {
    server.project(P)
    server.project(Q, 'Album')
    server.photo(TWO, JUNE, { project: P, sha: `sha-${ONE}` })
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const { ask, sendLibrary } = await start(phone, server)
    await ask('/v1/projects')
    const shown = async () => (await ask(`/v1/projects/${P}/assets?sort=newest`)).body
    expect(await shown()).toHaveLength(2)
    await ask(...linkTo(Q, [ONE]))
    await ask(...mark(P, [ONE], { rating: 5 }))
    await ask(...mark(Q, [ONE], { picked: true }))
    await ask(...edit(P, ONE, GRAIN))
    const version = { name: 'Before', adjustments: GRAIN }
    await ask(`/v1/projects/${P}/assets/${ONE}/versions`, 'PUT', version)
    // The backup has compared them.
    phone.uploaded(ONE, TWO)
    expect(await sendLibrary()).toBe(true)
    expect(server.marks(P, TWO)).toMatchObject({ rating: 5, edits: { quick_fix: GRAIN } })
    expect(server.marks(Q, TWO)).toMatchObject({ flag: 'picked' })
    expect(await shown()).toHaveLength(1)
    expect(server.versions).toEqual([{ photo: TWO, name: 'Before' }])
    // The phone has never seen the edits of the server. So it says that it knows of none, and if
    // there are some, the server keeps those that lose as a version.
    const [sent] = server
      .asked('POST', /device-changes/)
      .flatMap(({ body }) => body.photos)
      .filter(({ edits }: any) => edits) as any[]
    expect(sent.edits).toMatchObject({ base: null, now: GRAIN })
    expect(Date.parse(sent.edits.changed_at)).toBeGreaterThan(Date.now() - 60_000)
    expect(changes()).toEqual([])
  })
})
