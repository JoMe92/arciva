import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOOK } from '../../api/__tests__/oldEdits'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'
import { beforeCall, edit, GRAIN, JUNE, mark, ONE, P, Q, ruleFor, start, THREE, TWO } from './start'

/** Changes of photos of the phone on their way to the server. */

let phone: FakePhone
let server: FakeServer
beforeEach(() => {
  localStorage.clear()
  phone = new FakePhone()
  server = new FakeServer()
  server.project(P)
})
afterEach(() => {
  phone.remove()
  vi.doUnmock('../../api/newEdits')
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const changes = () =>
  phone.rows<{ kind: string; photo: string; project: string }>(
    'SELECT kind, photo, project FROM changes ORDER BY kind, project'
  )

const minutes = (count: number) => Date.now() - count * 60_000

describe('edits', () => {
  it('that come after dropped ones are sent, and shown', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const { ask, dropChanges, sendLibrary } = await start(phone, server)
    await ask(...edit(P, ONE, GRAIN))
    await dropChanges([ONE])
    await ask(...edit(P, ONE, { texture: 7 }))
    server.photo(ONE, JUNE, { project: P })
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.marks(P, ONE)?.edits).toEqual({ quick_fix: { texture: 7 } })
    expect(changes()).toEqual([])
  })

  it('that come after dropped ones still know what the server has got', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const { ask, dropChanges, sendLibrary } = await start(phone, server)
    await ask(...edit(P, ONE, { texture: 6 }))
    phone.db.prepare('UPDATE changes SET dataJson = ?').run(JSON.stringify({ base: GRAIN }))
    await dropChanges([ONE])
    await dropChanges([ONE])
    await ask(...edit(P, ONE, { texture: 7 }))
    server.photo(ONE, JUNE, { project: P, edits: { quick_fix: GRAIN } })
    phone.uploaded(ONE)
    await sendLibrary()
    const [{ body }] = server.asked('POST', /device-changes/)
    expect(body.photos).toMatchObject([{ edits: { base: GRAIN, now: { texture: 7 } } }])
  })

  it.each([
    ['server-old', { features: [] as string[] }],
    ['connection', { featuresStatus: 503 }],
  ])(
    'wait for a server that would lose a part of them, while stars and others arrive: %s',
    async (reason, trouble) => {
      const look = { ...LOOK, texture: 3 }
      Object.assign(server, trouble)
      server.photo(ONE, JUNE, { project: P })
      server.photo(TWO, JUNE, { project: P })
      phone.photo({ id: ONE, rule: 'camera' })
      phone.photo({ id: TWO, rule: 'camera' })
      phone.rules = [ruleFor(P)]
      const { ask, currentLibrary, sendLibrary } = await start(phone, server)
      await ask(...edit(P, ONE, look))
      await ask(...edit(P, TWO, { texture: 7 }))
      await ask(...mark(P, [ONE], { rating: 4 }))
      await ask(`/v1/projects/${P}/assets/${TWO}/versions`, 'PUT', { name: 'A', adjustments: look })
      phone.uploaded(ONE)
      phone.uploaded(TWO)
      await sendLibrary()
      expect(server.marks(P, TWO)?.edits).toEqual({ quick_fix: { texture: 7 } })
      expect(server.marks(P, ONE)).toMatchObject({ rating: 4, edits: null })
      expect(server.versions).toEqual([])
      expect(changes()).toEqual([
        { kind: 'phone-edits', photo: ONE, project: P },
        { kind: 'version', photo: TWO, project: P },
      ])
      const { waitingChanges } = await import('../sync')
      const waiting = await waitingChanges((await currentLibrary())!)
      expect(waiting.map((change) => change.reason)).toEqual([reason, reason])

      // The server was updated while the app is open.
      Object.assign(server, { features: ['look-steps'], featuresStatus: 200 })
      await sendLibrary()
      expect(server.marks(P, ONE)?.edits).toEqual({ quick_fix: look })
      expect(server.versions).toEqual([{ photo: TWO, name: 'A' }])
      expect(changes()).toEqual([])
    }
  )

  const twoPhotos = async () => {
    server.features = []
    for (const id of [ONE, TWO]) {
      server.photo(id, JUNE, { project: P, edits: { quick_fix: { texture: 1 } } })
      phone.photo({ id, rule: 'camera' })
    }
    phone.rules = [ruleFor(P)]
    return start(phone, server)
  }
  const arrive = () => [ONE, TWO].forEach((id) => phone.uploaded(id))
  const questions = () => server.asked('GET', /features/).length

  it('that replace a look go to a server that does not know looks', async () => {
    const { ask, sendLibrary } = await twoPhotos()
    await ask(...edit(P, ONE, { texture: 7 }))
    phone.db.prepare('UPDATE changes SET dataJson = ?').run(JSON.stringify({ base: LOOK }))
    await ask(...mark(P, [TWO], { rating: 4 }))
    arrive()
    await sendLibrary()
    expect(server.marks(P, ONE)?.edits).toEqual({ quick_fix: { texture: 7 } })
    expect(server.marks(P, TWO)?.rating).toBe(4)
    expect(changes()).toEqual([])
    expect(questions()).toBe(0)
  })

  it('wait together after a single question', async () => {
    const { ask, sendLibrary } = await twoPhotos()
    await ask(...edit(P, ONE, LOOK))
    await ask(...edit(P, TWO, LOOK))
    arrive()
    await sendLibrary()
    expect(changes().map(({ kind }) => kind)).toEqual(['phone-edits', 'phone-edits'])
    expect(questions()).toBe(1)
  })

  it('do not stop the others if only the request finds that they are too new', async () => {
    vi.doMock('../../api/newEdits', async (load) => ({
      ...(await load<typeof import('../../api/newEdits')>()),
      losesEdits: () => false,
    }))
    const { ask, sendLibrary, waitingChanges } = await twoPhotos()
    await ask(...edit(P, ONE, LOOK))
    await ask(...mark(P, [ONE, TWO], { rating: 4 }))
    await ask(`/v1/projects/${P}/assets/${TWO}/versions`, 'PUT', { name: 'A', adjustments: LOOK })
    // A look that was saved before the phone had an account.
    phone.db
      .prepare("INSERT INTO changes (id, scope, kind, dataJson, at) VALUES ('l', ?, 'look', ?, 1)")
      .run(phone.scope, JSON.stringify({ name: 'B', adjustments: LOOK }))
    arrive()
    await sendLibrary()
    expect([ONE, TWO].map((id) => server.marks(P, id))).toMatchObject([
      { rating: 4, edits: { quick_fix: { texture: 1 } } },
      { rating: 4, edits: { quick_fix: { texture: 1 } } },
    ])
    expect(server.versions).toEqual([])
    expect(server.asked('PUT', /looks/)).toEqual([])
    expect(changes().map(({ kind }) => kind)).toEqual(['look', 'phone-edits', 'version'])
    expect((await waitingChanges()).map(({ reason }) => reason)).toEqual([
      'server-old',
      'server-old',
    ])

    server.features = ['look-steps']
    await sendLibrary()
    expect(server.marks(P, ONE)?.edits).toEqual({ quick_fix: LOOK })
    expect(changes()).toEqual([])
  })

  it('that were taken back do not make the server save its own again without a part', async () => {
    const { ask, dropChanges, sendLibrary } = await twoPhotos()
    server.marks(P, ONE)!.edits = { quick_fix: LOOK }
    await ask(...edit(P, ONE, { texture: 7 }))
    await ask(...mark(P, [TWO], { rating: 4 }))
    await dropChanges([ONE])
    arrive()
    await sendLibrary()
    expect(server.marks(P, ONE)?.edits).toEqual({ quick_fix: LOOK })
    expect(server.marks(P, TWO)?.rating).toBe(4)
  })

  it('do not lose against stars that were set later', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const { ask } = await start(phone, server)
    await ask(...mark(P, [ONE], { rating: 5 }))
    const items = [{ asset_id: ONE, adjustments: GRAIN, age_seconds: 60 }]
    const { body } = await ask(`/v1/projects/${P}/assets/quick-fix:batch`, 'POST', { items })
    expect(body.refused).toEqual([])
  })
})

describe('a rule that leads to another project before the upload', () => {
  beforeEach(() => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.photo({ id: TWO, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    server.project(Q, 'New')
  })
  const upload = (project?: string) => {
    server.photo(ONE, JUNE, { project })
    phone.uploaded(ONE)
  }

  it.each([
    ['another project', Q],
    ['no project', null],
  ])('leaves photos with stars where they are: %s', async (_, next) => {
    const { ask, lookAtGallery, sendLibrary, waitingChanges } = await start(phone, server)
    await ask(...mark(P, [ONE], { rating: 5 }))
    phone.rules = [ruleFor(next)]
    await lookAtGallery()
    // Nobody has asked for the other one to be there.
    expect(changes().filter(({ kind }) => kind === 'link')).toEqual([
      { kind: 'link', photo: ONE, project: P },
    ])
    upload(next ?? undefined)
    await sendLibrary()
    expect(server.marks(P, ONE)?.rating).toBe(5)
    expect(await waitingChanges()).toEqual([])
    expect(changes()).toEqual([])
  })

  it('also if the upload was faster than the look at the rules', async () => {
    const { ask, lookAtGallery, waitingChanges } = await start(phone, server)
    await ask(...mark(P, [ONE], { rating: 5 }))
    upload(Q)
    phone.rules = [ruleFor(Q)]
    await lookAtGallery()
    expect(server.marks(P, ONE)?.rating).toBe(5)
    expect(await waitingChanges()).toEqual([])
  })

  it('makes a project that only the backup would have made', async () => {
    server.projects.delete(P)
    const { ask, lookAtGallery, sendLibrary } = await start(phone, server)
    await ask(...mark(P, [ONE], { rating: 5 }))
    phone.rules = []
    await lookAtGallery()
    upload()
    await sendLibrary()
    expect(server.projects.get(P)?.title).toBe('Trip')
    expect(server.marks(P, ONE)?.rating).toBe(5)
  })

  it('says nothing if the app does not answer', async () => {
    const { ask, lookAtGallery } = await start(phone, server)
    await ask(...mark(P, [ONE], { rating: 5 }))
    phone.rules = undefined as never
    await lookAtGallery()
    expect(changes().map(({ kind }) => kind)).toEqual(['phone-marks'])
  })

  it('also counts for a library that began without a server', async () => {
    phone.scope = ''
    const alone = await start(phone, server)
    phone.db.exec("UPDATE photos SET scope = ''")
    await alone.lookAtGallery()
    await alone.ask(...mark(P, [ONE], { rating: 5 }))
    phone.scope = 'server account'
    // Nobody has confirmed them for this account.
    phone.rulesOf = null
    server.projects.delete(P)
    const { takeOverLibrary, sendLibrary } = await start(phone, server)
    await takeOverLibrary('')
    upload()
    await sendLibrary()
    expect(server.marks(P, ONE)?.rating).toBe(5)
  })
})

describe('marks', () => {
  beforeEach(() => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
  })

  it('are sent with their own time, so that an old one does not replace a newer one', async () => {
    const { ask, sendLibrary } = await start(phone, server)
    const now = vi.spyOn(Date, 'now')
    now.mockReturnValue(minutes(60))
    await ask(...mark(P, [ONE], { picked: true }))
    now.mockRestore()
    await ask(...mark(P, [ONE], { rating: 4 }))
    // The pick has come with the upload, and then a computer has rejected the photo.
    server.photo(ONE, JUNE, { project: P, flag: 'rejected' })
    server.projects.get(P)!.markedAt.set(ONE, minutes(30))
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.marks(P, ONE)).toMatchObject({ rating: 4, flag: 'rejected' })
    expect(changes()).toEqual([])
  })

  it('all arrive if nobody else has changed any', async () => {
    const { ask, sendLibrary } = await start(phone, server)
    const now = vi.spyOn(Date, 'now')
    for (const [ago, marks] of [
      [60, { picked: true }],
      [40, { color_label: 'Red' }],
      [20, { rating: 3 }],
    ] as const) {
      now.mockReturnValue(minutes(ago))
      await ask(...mark(P, [ONE], marks))
    }
    now.mockRestore()
    server.photo(ONE, JUNE, { project: P })
    phone.uploaded(ONE)
    await sendLibrary()
    expect(server.marks(P, ONE)).toMatchObject({ rating: 3, color_label: 'Red', flag: 'picked' })
    expect(changes()).toEqual([])
  })

  it('that are changed while others are sent keep their time and their base', async () => {
    const { ask, sendLibrary } = await start(phone, server)
    await ask(...mark(P, [ONE], { rating: 4 }))
    server.photo(ONE, JUNE, { project: P })
    phone.uploaded(ONE)
    const real = fetch
    let first = true
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const answer = await real(url, init)
      if (/device-changes/.test(url) && first) {
        first = false
        await new Promise((done) => setTimeout(done, 5))
        await ask(...mark(P, [ONE], { rating: 2 }))
      }
      return answer
    })
    await sendLibrary()
    await sendLibrary()
    const sent = server.asked('POST', /device-changes/).map(({ body }) => body.photos as any)
    expect(sent.at(-1)).toMatchObject([{ marks: { base: { rating: 4 }, now: { rating: 2 } } }])
    expect(server.marks(P, ONE)?.rating).toBe(2)
    expect(changes()).toEqual([])
  })
})

describe('a photo that gets its new ID between two steps', () => {
  it('does not lose the star: the outbox sends it again', async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const { box, ask } = await start(phone, server)
    box.noteServerPhotos(P, (await ask(`/v1/projects/${P}/assets?sort=newest`)).body)
    server.photo(TWO, JUNE, { project: P, sha: `sha-${ONE}` })
    let done = false
    beforeCall((method, { steps }) => {
      if (done || method !== 'run' || !/UPDATE inProjects/.test(steps[0].sql)) return
      done = true
      phone.db.exec(`UPDATE photos SET id = '${TWO}', onServer = 1 WHERE id = '${ONE}';
        UPDATE inProjects SET photo = '${TWO}'`)
      setTimeout(() => phone.tell('photoId', { from: ONE, to: TWO }), 50)
    })
    box.queueMarks(P, [ONE], { rating: 5 })
    expect(await box.sendNow()).toBe(false)
    expect(box.outboxState().waiting).toBe(1)
    await new Promise((later) => setTimeout(later, 100))
    expect(await box.sendNow()).toBe(true)
    expect(server.marks(P, TWO)?.rating).toBe(5)
  })
})

describe('photos that cannot get their changes', () => {
  const many = Array.from({ length: 60 }, (_, index) => idOf((0x10000 + index).toString(16)))

  it('cost few requests, and none for a star on another photo', async () => {
    for (const id of many) phone.photo({ id, rule: 'camera' })
    phone.photo({ id: THREE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const { ask, sendLibrary, waitingChanges } = await start(phone, server)
    await ask(...mark(P, many, { rating: 3 }))
    // Somebody has taken all of them out of the project.
    for (const id of many) server.photo(id, JUNE)
    phone.db.exec(`UPDATE photos SET onServer = 1 WHERE id <> '${THREE}'`)
    const cost = async () => {
      const before = server.calls.length
      await sendLibrary()
      return server.calls.length - before
    }
    expect(await cost()).toBeLessThan(6)
    expect((await waitingChanges()).map(({ reason }) => reason)).toEqual(
      many.map(() => 'not-in-project')
    )
    await ask(...mark(P, [THREE], { rating: 3 }))
    expect(await cost()).toBe(0)
    await ask(...mark(P, [many[0]], { rating: 4 }))
    expect(await cost()).toBeGreaterThan(0)
  })

  it('do not stop the others from getting into a project', async () => {
    server.project(Q)
    for (const id of many) phone.photo({ id })
    const { ask, sendLibrary } = await start(phone, server)
    await ask(`/v1/projects/${Q}/assets:link`, 'POST', { asset_ids: many })
    for (const id of many) server.photo(id, JUNE)
    server.photos.get(many[7])!.state = 'trashed'
    server.photo(TWO, JUNE, { sha: 'another' })
    server.photos.set(many[8], { ...server.photos.get(many[8])!, state: 'deleted' })
    phone.db.exec('UPDATE photos SET onServer = 1')
    const before = server.calls.length
    await sendLibrary()
    expect(server.calls.length - before).toBeLessThan(6)
    expect(server.projects.get(Q)!.photos.size).toBe(many.length - 2)
    expect(phone.rows('SELECT state FROM photos WHERE state <> ? ORDER BY state', 'here')).toEqual([
      { state: 'deleted' },
      { state: 'trashed' },
    ])
  })
})
