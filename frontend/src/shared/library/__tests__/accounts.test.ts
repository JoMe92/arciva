import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'
import { turned } from './turned'
import {
  beforeCall,
  DAY,
  edit,
  GRAIN,
  JUNE,
  loadPage,
  mark,
  ONE,
  P,
  Q,
  ruleFor,
  start,
  THREE,
  TWO,
} from './start'

/** Projects, pages and accounts of the local library. */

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
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
const changes = () =>
  phone.rows<{ kind: string; photo: string; project: string }>(
    'SELECT kind, photo, project FROM changes ORDER BY kind, project'
  )

describe('rules of another account', () => {
  it('give no project to whoever is logged in now', async () => {
    phone.scope = 'server other'
    phone.photo({ id: ONE, rule: null })
    server.projects.clear()
    phone.rules = [ruleFor(P, { title: 'Secret trip' })]
    phone.rulesOf = 'account'
    const { ask } = await start(phone, server, 'other')
    expect((await ask('/v1/projects')).body).toEqual([])
    expect(phone.rows('SELECT * FROM projects')).toEqual([])

    phone.scope = 'server account'
    await start(phone, server)
    expect(phone.rows('SELECT scope, title FROM projects')).toEqual([
      { scope: 'server account', title: 'Secret trip' },
    ])
  })
})

describe('the project of a rule', () => {
  beforeEach(() => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
  })
  const rename = async () => {
    const page = await start(phone, server)
    server.offline = true
    await page.ask(`/v1/projects/${P}`, 'PATCH', { title: 'My name' })
    server.offline = false
    return page
  }

  it('keeps its new name if the list comes before the change is sent', async () => {
    await rename()
    const page = await loadPage(phone)
    const titles = async () =>
      (await page.ask('/v1/projects')).body.map(({ title }: { title: string }) => title)
    expect(await titles()).toEqual(['My name'])
    expect((await page.ask(`/v1/projects/${P}`)).body.title).toBe('My name')
    await page.openLibrary('account')
    await page.lookAtGallery()
    await page.sendLibrary()
    expect(server.projects.get(P)?.title).toBe('My name')
    expect(await titles()).toEqual(['My name'])
    expect(changes()).toEqual([])
  })

  it('keeps on the server what the user has not changed', async () => {
    const data = { client: 'Ada', note: 'Bring tea', tags: ['sea'], archived: true }
    server.project(P, 'Trip', data)
    const { sendLibrary } = await rename()
    await sendLibrary()
    expect(server.projects.get(P)).toMatchObject({ title: 'My name', data })
    expect(server.asked('PATCH', /projects/).at(-1)!.body).toEqual({ title: 'My name' })
  })

  it('does not go back to a name from before the last change', async () => {
    const { ask, sendLibrary } = await rename()
    await ask(`/v1/projects/${P}`, 'PATCH', { title: 'The last one' })
    await sendLibrary()
    expect(server.projects.get(P)?.title).toBe('The last one')
  })

  it('can do what a server does, as the server may have it', async () => {
    const { ask } = await start(phone, server)
    const { status } = await ask(`/v1/projects/${P}/galleries`)
    expect(status).toBe(404)
    expect(server.asked('GET', /galleries/)).toHaveLength(1)
    server.offline = true
    const { body } = await ask('/v1/projects', 'POST', { title: 'Hike' })
    server.offline = false
    expect((await ask(`/v1/projects/${body.id}/galleries`)).status).toBe(501)
  })
})

describe('the list of projects with photos', () => {
  it('has each project once, also over several pages', async () => {
    const R = idOf('cccc')
    phone.photo({ id: ONE, rule: 'camera' })
    phone.photo({ id: TWO, rule: 'chats' })
    server.project(R, 'Rule')
    phone.rules = [ruleFor(P), ruleFor(R, { id: 'chats', title: 'Rule' })]
    const { ask } = await start(phone, server)
    await ask('/v1/projects')
    const real = fetch
    const project = (project_id: string, name: string) => ({
      project_id,
      name,
      asset_count: 1,
      updated_at: '2020-01-01T00:00:00Z',
      cover_thumb: null,
    })
    const pages: Record<string, object> = {
      '0': { projects: [project(THREE, 'A')], next_cursor: '1' },
      '1': { projects: [project(R, 'Rule')], next_cursor: '2' },
      '2': { projects: [project(Q, 'B')], next_cursor: null },
    }
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
      /image-hub\/projects/.test(url)
        ? Response.json(pages[/cursor=(\d)/.exec(url)?.[1] ?? '0'])
        : real(url, init)
    )
    const found: string[] = []
    for (const cursor of ['', '?cursor=1', '?cursor=2']) {
      const { body } = await ask(`/v1/image-hub/projects${cursor}`)
      found.push(...body.projects.map(({ name }: { name: string }) => name))
    }
    expect(found.sort()).toEqual(['A', 'B', 'Rule', 'Trip'])
  })
})

describe('a list of very many projects', () => {
  it('asks the app only a few times, and says of each what its own page says', async () => {
    phone.scope = ''
    const NEW = idOf('ffff')
    for (const [id, name] of [ONE, TWO, NEW].map((id, index) => [id, `${index}`]))
      phone.photo({ id, scope: '', name: `${name}.jpg`, sha256: name })
    const [GONE, REMOVED, THEIRS] = ['aa01', 'aa02', 'aa03'].map(idOf)
    phone.photo({ id: GONE, scope: '', state: 'gone', sha256: 'gone' })
    phone.photo({ id: REMOVED, scope: '', state: 'removed', sha256: 'removed' })
    // Another account of the phone has its own library.
    phone.photo({ id: THEIRS, scope: 'server other', sha256: 'theirs' })
    const projects = Array.from(
      { length: 300 },
      (_, index) => `${index}`.padStart(8, '0') + P.slice(8)
    )
    phone.db.exec(`INSERT INTO projects (id, scope, title, createdAt)
        VALUES ${projects.map((id, index) => `('${id}', '', 'P${index}', ${index})`).join()};
      INSERT INTO inProjects (project, photo, flag, addedAt) VALUES
        ('${projects[0]}', '${ONE}', NULL, 1), ('${projects[0]}', '${TWO}', NULL, 2),
        ('${projects[1]}', '${ONE}', 'picked', 1), ('${projects[1]}', '${TWO}', NULL, 2),
        ('${projects[2]}', '${NEW}', NULL, 1), ('${projects[2]}', '${ONE}', NULL, 1),
        ('${projects[2]}', '${TWO}', 'rejected', 3), ('${projects[3]}', '${ONE}', 'rejected', 1),
        ('${projects[4]}', '${GONE}', 'picked', 9), ('${projects[4]}', '${REMOVED}', 'picked', 8),
        ('${projects[4]}', '${ONE}', NULL, 1), ('${projects[5]}', '${REMOVED}', NULL, 1);
      INSERT INTO projects (id, scope, title, createdAt) VALUES ('${Q}', 'server other', 'Theirs', 999);
      INSERT INTO inProjects (project, photo, addedAt) VALUES ('${Q}', '${THEIRS}', 1)`)
    const { ask } = await start(phone, server)
    await ask('/v1/projects')
    const native = vi.spyOn(
      (window as unknown as { Capacitor: { nativePromise: () => Promise<unknown> } }).Capacitor,
      'nativePromise'
    )
    const { body } = await ask('/v1/projects')
    expect(native.mock.calls.length).toBeLessThan(20)
    // For each project only its own photos, never all of the phone: that took minutes.
    const calls = native.mock.calls as unknown as [string, string, { steps?: { sql: string }[] }][]
    const plans = calls
      .flatMap(([, , options]) => options.steps ?? [])
      .filter(({ sql }) => sql.includes('inProjects link'))
      .map(({ sql }) => phone.rows<{ detail: string }>(`EXPLAIN QUERY PLAN ${sql}`))
    expect(plans.length).toBeGreaterThan(0)
    for (const details of plans.map((plan) => plan.map(({ detail }) => detail))) {
      expect(details.filter((detail) => /^SEARCH photos/.test(detail)).length).toBeGreaterThan(0)
      for (const detail of details.filter((one) => /(SCAN|SEARCH) photos\b/.test(one)))
        expect(detail).toMatch(/\(id=\?\)/)
    }
    native.mockRestore()
    expect(body).toHaveLength(300)
    const shown = new Map(
      (body as { id: string; asset_count: number; preview_images: object[] }[]).map((project) => [
        project.id,
        project,
      ])
    )
    for (const id of projects.slice(0, 7)) {
      const alone = (await ask(`/v1/projects/${id}`)).body
      expect(shown.get(id)).toEqual({
        ...alone,
        preview_images: alone.preview_images.slice(0, 1),
      })
    }
    expect(projects.slice(0, 7).map((id) => shown.get(id)!.asset_count)).toEqual([
      2, 2, 3, 1, 1, 0, 0,
    ])
    // The newest first, and nothing of the other account.
    expect((body as { id: string }[]).map(({ id }) => id)).toEqual([...projects].reverse())
  })
})

describe('pages of the library', () => {
  it.each([['with'], ['without']])(
    'are right after new photos on the server, %s a question for changes',
    async (question) => {
      const all: string[] = []
      for (let index = 0; index < 40; index += 1) {
        const id = idOf((0x10000 + index).toString(16))
        const taken = JUNE - index * 3_600_000
        if (index % 2) phone.photo({ id, taken })
        else server.photo(id, taken)
        all.push(id)
      }
      const { ask } = await start(phone, server)
      const page = async (cursor: number) =>
        (await ask(`/v1/image-hub/assets?mode=all&limit=10&cursor=${cursor}`)).body.assets.map(
          ({ asset_id }: { asset_id: string }) => asset_id
        )
      await page(0)
      await page(20)
      for (let index = 0; index < 6; index += 1) {
        const id = idOf((0x20000 + index).toString(16))
        server.photo(id, JUNE + DAY + index)
        all.unshift(id)
      }
      if (question === 'with') {
        server.changed = all.slice(0, 6)
        await ask('/v1/image-hub/changes')
      }
      expect(await page(20)).toEqual(all.slice(20, 30))
    }
  )

  it('are right after a photo was replaced by another one, which leaves their number', async () => {
    for (const [id, taken] of [
      [ONE, JUNE],
      [TWO, JUNE - 1000],
    ] as const)
      server.photo(id, taken)
    phone.photo({ id: THREE, taken: JUNE - 500 })
    const { ask } = await start(phone, server)
    const page = async () =>
      (await ask('/v1/image-hub/assets?mode=all&limit=1&cursor=1')).body.assets[0].asset_id
    expect(await page()).toBe(THREE)
    server.photos.delete(TWO)
    server.photo(P, JUNE + 1000)
    server.changed = [P]
    await ask('/v1/image-hub/changes')
    expect(await page()).toBe(ONE)
  })
})

describe('many new IDs', () => {
  const uuid = (number: number, kind: string) =>
    `${number.toString(16).padStart(8, '0')}-0000-4000-${kind}000-000000000000`

  it('are followed over several steps', async () => {
    const { currentLibrary } = await start(phone, server)
    const lib = currentLibrary()!
    lib.rename(ONE, TWO)
    lib.rename(THREE, TWO)
    lib.rename(TWO, P)
    expect(lib.withPresentIds(`/a/${ONE}/${THREE}?b=${TWO},${Q}`)).toBe(`/a/${P}/${P}?b=${P},${Q}`)
    lib.rename(P, ONE)
    expect(lib.withPresentIds([ONE, TWO, THREE, P].join())).toBe([ONE, ONE, ONE, ONE].join())
  })

  it('do not block the page', async () => {
    const { currentLibrary, box } = await start(phone, server)
    const lib = currentLibrary()!
    box.noteServerPhotos(
      P,
      Array.from({ length: 5_000 }, (_, n) => ({ id: uuid(n, 'd') })) as never
    )
    const body = JSON.stringify(Array.from({ length: 1_000 }, (_, n) => uuid(n + 900_000, 'c')))
    const start_ = performance.now()
    for (let n = 0; n < 20_000; n += 1) {
      lib.rename(uuid(n, 'a'), uuid(n, 'b'))
      box.renamePhoto(uuid(n, 'a'), uuid(n, 'b'))
    }
    expect(lib.withPresentIds(body)).toBe(body)
    // It took more than 60 seconds. Other work on the same machine makes it slower.
    expect(performance.now() - start_).toBeLessThan(3_000)
  }, 90_000)
})

describe('whose session it is', () => {
  it('is asked before anything is sent', async () => {
    phone.photo({ id: ONE, onServer: true })
    const first = await start(phone, server)
    server.offline = true
    await first.ask('/v1/projects', 'POST', { title: 'Private' })
    first.box.queueMarks(P, [TWO], { rating: 5 })
    await vi.waitFor(() => expect(changes()).toHaveLength(2))
    server.offline = false

    // The app has ended right after the login of somebody else.
    const page = await loadPage(phone)
    server.account = 'other'
    server.projects.clear()
    server.calls.length = 0
    await page.openLibrary('account')
    await page.lookAtGallery()
    expect(await page.box.sendNow()).toBe(false)
    expect(await page.sendLibrary()).toBe(false)
    expect(server.calls.filter(({ method }) => method !== 'GET')).toEqual([])
    expect(changes().map(({ kind }) => kind)).toEqual(['marks', 'project'])

    server.account = 'account'
    server.project(P)
    server.photo(TWO, JUNE, { project: P })
    expect(await page.box.sendNow()).toBe(true)
    expect(await page.sendLibrary()).toBe(true)
    expect(server.marks(P, TWO)?.rating).toBe(5)
    expect([...server.projects.values()].map(({ title }) => title)).toEqual(['Trip', 'Private'])
  })

  it('is not known from an answer that the app has kept', async () => {
    phone.photo({ id: ONE, onServer: true })
    const first = await start(phone, server)
    server.offline = true
    await first.ask('/v1/projects', 'POST', { title: 'Private' })
    server.offline = false
    const real = fetch
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const answer = await real(url, init)
      if (/auth\/me/.test(url)) answer.headers.set('X-Arciva-Kept', '1')
      return answer
    })
    const { sendLibrary } = await start(phone, server)
    expect(await sendLibrary()).toBe(false)
    expect(server.asked('POST', /projects/)).toEqual([])
  })
})

describe('two people who move to another server with one phone', () => {
  const [mine, theirs] = ['me@example.com', 'other@example.com']
  const titles = (scope: string) =>
    phone.rows<{ title: string }>('SELECT title FROM projects WHERE scope = ?', scope)

  beforeEach(async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const first = await start(phone, server)
    await first.ask(...mark(P, [ONE], { rating: 5 }))

    phone.scope = 'server other'
    server.projects.clear()
    server.project(Q, 'Surprise')
    phone.photo({ id: TWO, rule: 'chats' })
    phone.rules = [ruleFor(Q, { id: 'chats', title: 'Surprise' })]
    const second = await start(phone, server, 'other', theirs)
    await second.ask(...mark(Q, [TWO], { rating: 3 }))
    server.projects.clear()
    phone.rules = []
  })

  it('are only offered their own library', async () => {
    phone.scope = 'second other'
    const second = await start(phone, server, 'other', theirs)
    const offered = await second.otherLibraries()
    expect(offered.map(({ scope }) => scope)).toEqual(['server other'])
    await expect(second.takeOverLibrary('server account')).rejects.toThrow()
    await second.takeOverLibrary('server other')
    expect(titles('second other')).toEqual([{ title: 'Surprise' }])
    expect(await second.otherLibraries()).toEqual([])

    phone.scope = 'second account'
    const first = await start(phone, server, 'account', mine)
    expect((await first.otherLibraries()).map(({ scope }) => scope)).toEqual(['server account'])
    await first.takeOverLibrary('server account')
    expect(titles('second account')).toEqual([{ title: 'Trip' }])
  })

  it('hear nothing of a library with another email, until they name it', async () => {
    phone.scope = 'second account'
    const { otherLibraries, librariesOf, takeOverLibrary } = await start(
      phone,
      server,
      'account',
      'new@example.com'
    )
    expect(await otherLibraries()).toEqual([])
    expect(await librariesOf('wrong@example.com')).toEqual([])
    const [{ scope }] = await librariesOf(' Me@Example.com')
    expect(scope).toBe('server account')
    await expect(takeOverLibrary(scope)).rejects.toThrow()
    await expect(takeOverLibrary(scope, theirs)).rejects.toThrow()
    await takeOverLibrary(scope, mine)
    expect(titles('second account')).toEqual([{ title: 'Trip' }])
    expect(await librariesOf(mine)).toEqual([])
  })

  it('hear nothing of another account of the same server, also if they name it', async () => {
    phone.scope = 'server third'
    const { otherLibraries, librariesOf } = await start(phone, server, 'third', 'new@example.com')
    expect(await otherLibraries()).toEqual([])
    expect(await librariesOf(mine)).toEqual([])
  })

  it('hear nothing of a library that does not say whose it is', async () => {
    phone.db.exec("DELETE FROM facts WHERE name = 'login'")
    phone.scope = 'second account'
    const { otherLibraries, librariesOf } = await start(phone, server, 'account', mine)
    expect(await otherLibraries()).toEqual([])
    expect(await librariesOf(mine)).toEqual([])
  })
})

describe('a library that was taken over', () => {
  beforeEach(async () => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const { ask } = await start(phone, server)
    await ask(...mark(P, [ONE], { rating: 5 }))
    await ask(...edit(P, ONE, GRAIN))
    phone.scope = 'second account'
    phone.rules = []
  })

  it('is not offered again, and still to another account of the same login', async () => {
    const { otherLibraries, takeOverLibrary } = await start(phone, server)
    const [{ scope }] = await otherLibraries()
    await takeOverLibrary(scope)
    expect(await otherLibraries()).toEqual([])
    await expect(takeOverLibrary(scope)).rejects.toThrow()
    expect(phone.rows('SELECT id FROM projects WHERE scope = ?', 'second account')).toHaveLength(1)
    phone.scope = 'second other'
    const next = await start(phone, server, 'other')
    expect(await next.otherLibraries()).toHaveLength(1)
  })

  // The app reads the date in a file for which Android has none, in one library after the other.
  it.each([
    ['this library', 'second account'],
    ['the other one', 'server account'],
  ])('knows a photo whose date was only read in %s', async (_, read) => {
    const [day, copied] = [Date.UTC(2026, 4, 1), Date.UTC(2026, 5, 1)]
    phone.photo({ id: TWO, name: `${ONE.slice(0, 4)}.jpg`, sha256: null })
    phone.db.exec(`UPDATE photos SET taken = ${copied};
      UPDATE photos SET fileDate = taken, taken = ${day} WHERE scope = '${read}';
      INSERT INTO places (photo, volume, mediaId, dated) VALUES ('${ONE}', 'v', 1, 1)`)
    const { otherLibraries, takeOverLibrary } = await start(phone, server)
    await takeOverLibrary((await otherLibraries())[0].scope)
    expect(phone.rows("SELECT id FROM photos WHERE scope = 'second account'")).toEqual([
      { id: TWO },
    ])
    // The file is read once more if the row that has it now does not know the date.
    const dated = read === 'server account' ? 0 : 1
    expect(phone.rows('SELECT photo, dated FROM places ORDER BY photo')).toEqual([
      { photo: ONE, dated: 1 },
      { photo: TWO, dated },
    ])
  })

  it('keeps the file already seen at the same place in the new library', async () => {
    phone.photo({ id: TWO, name: 'new.jpg' })
    phone.photo({ id: THREE, scope: '', sha256: null })
    phone.db.exec(`INSERT INTO places (photo, volume, mediaId) VALUES
      ('${ONE}', 'v', 1), ('${TWO}', 'v', 1), ('${THREE}', 'v', 1)`)
    const page = await start(phone, server)
    await page.takeOverLibrary('server account')
    expect(phone.rows('SELECT photo FROM places ORDER BY photo')).toEqual([
      { photo: ONE },
      { photo: TWO },
      { photo: THREE },
    ])
    expect(await page.galleryIdOf(TWO)).toBe('image/1')
  })

  it('is not offered again for a photo whose time is in the future', async () => {
    phone.db.exec(`UPDATE photos SET added = ${Date.now() + DAY}`)
    const { otherLibraries, takeOverLibrary } = await start(phone, server)
    await takeOverLibrary((await otherLibraries())[0].scope)
    expect(await otherLibraries()).toEqual([])
  })

  it('is offered again with something new, which goes to the same project', async () => {
    const first = await start(phone, server)
    const [{ scope }] = await first.otherLibraries()
    await first.takeOverLibrary(scope)
    const mine = phone.rows<{ id: string }>('SELECT id FROM projects WHERE scope = ?', phone.scope!)
    // All of it has arrived.
    phone.db.exec(`DELETE FROM changes WHERE scope = 'second account';
      UPDATE photos SET onServer = 1 WHERE scope = 'second account'`)
    await new Promise((later) => setTimeout(later, 5))

    phone.scope = scope
    phone.photo({ id: TWO, rule: 'camera' })
    phone.rules = [ruleFor(P)]
    const back = await start(phone, server)
    await back.ask(...mark(P, [TWO], { rating: 2 }))
    server.offline = true
    await back.ask(`/v1/projects/${P}`, 'PATCH', { title: 'Wedding' })
    server.offline = false

    phone.scope = 'second account'
    phone.rules = []
    const { otherLibraries, takeOverLibrary, sendLibrary } = await start(phone, server)
    expect(await otherLibraries()).toHaveLength(1)
    await takeOverLibrary(scope)
    expect(phone.rows('SELECT id FROM projects WHERE scope = ?', phone.scope!)).toEqual(mine)
    expect(phone.rows('SELECT title FROM projects WHERE id = ?', mine[0].id)).toEqual([
      { title: 'Wedding' },
    ])
    await sendLibrary()
    expect(server.projects.get(mine[0].id)?.title).toBe('Wedding')
    const links = phone.rows<{ rating: number }>(
      'SELECT rating FROM inProjects WHERE project = ? ORDER BY rating',
      mine[0].id
    )
    expect(links.map(({ rating }) => rating)).toEqual([2, 5])
    // What has arrived already is not sent again.
    expect(changes().filter(({ project }) => project === mine[0].id)).toMatchObject([
      { kind: 'link' },
      { kind: 'phone-marks' },
    ])
  })

  describe('with a project that its server has deleted', () => {
    const OLD = 'server account'
    const photosOf = (scope: string) =>
      phone.rows<{ title: string; name: string; rating: number | null }>(
        `SELECT j.title, p.name, i.rating FROM inProjects i JOIN photos p ON p.id = i.photo
         JOIN projects j ON j.id = i.project AND j.gone = 0 WHERE p.scope = ? ORDER BY 1, 2`,
        scope
      )
    /** All of the first library has arrived, and then its server has deleted the project. */
    const deleteThere = (arrived = `scope = '${OLD}'`) =>
      phone.db.exec(`DELETE FROM changes WHERE scope = '${OLD}' AND ${arrived};
        UPDATE projects SET confirmed = 1, gone = 1 WHERE id = '${P}'`)
    const sentTitles = () => server.asked('POST', /projects$/).map(({ body }) => body.title)
    const link = (project: string, photo: string, rating: number | null = null) =>
      phone.db.exec(`INSERT INTO inProjects (project, photo, rating, addedAt, updatedAt)
        VALUES ('${project}', '${photo}', ${rating}, 1, 1)`)

    beforeEach(() => {
      phone.db.exec(`INSERT INTO photos (id, scope, state, sha256, name, onServer)
          VALUES ('${TWO}', '${OLD}', 'here', 'two', 'two.jpg', 0);
        INSERT INTO projects (id, scope, title, createdAt, updatedAt, confirmed, gone)
          VALUES ('${Q}', '${OLD}', 'Kept', 1, 1, 1, 0);
        UPDATE projects SET title = 'Deleted' WHERE id = '${P}'`)
      link(P, TWO, 2)
    })

    it('leaves it there, and brings all photos', async () => {
      link(Q, TWO, 3)
      deleteThere()
      const { otherLibraries, takeOverLibrary, sendLibrary } = await start(phone, server)
      await takeOverLibrary(OLD)
      expect(
        phone.rows("SELECT id FROM photos WHERE scope = 'second account' AND state = 'here'")
      ).toHaveLength(2)
      expect(photosOf('second account')).toEqual([{ title: 'Kept', name: 'two.jpg', rating: 3 }])
      await sendLibrary()
      expect(sentTitles()).toEqual(['Kept'])
      expect(await otherLibraries()).toEqual([])
      expect(phone.rows('SELECT gone FROM projects WHERE id = ?', P)).toEqual([{ gone: 1 }])
    })

    it('brings it back with the photos whose changes never reached the server', async () => {
      deleteThere(`photo <> '${ONE}'`)
      const { takeOverLibrary } = await start(phone, server)
      await takeOverLibrary(OLD)
      expect(photosOf('second account')).toMatchObject([{ title: 'Deleted', rating: 5 }])
    })

    it('gives such changes to another project of the photo', async () => {
      link(Q, ONE)
      deleteThere(`photo <> '${ONE}'`)
      const { takeOverLibrary, sendLibrary } = await start(phone, server)
      await takeOverLibrary(OLD)
      expect(photosOf('second account')).toMatchObject([{ title: 'Kept', rating: 5 }])
      await sendLibrary()
      expect(sentTitles()).toEqual(['Kept'])
      expect(photosOf(OLD)).toMatchObject([{ title: 'Kept', rating: null }])
    })

    it('takes only what is new from it the second time, into the same project', async () => {
      const { otherLibraries, takeOverLibrary } = await start(phone, server)
      await takeOverLibrary(OLD)
      const before = photosOf('second account')
      expect(before.map(({ title }) => title)).toEqual(['Deleted', 'Deleted'])
      const later = Date.now() + 1000
      phone.db.exec(`UPDATE inProjects SET rating = 1, updatedAt = ${later} WHERE project = '${P}'`)
      deleteThere()
      expect(await otherLibraries()).toEqual([])

      phone.db.exec(`INSERT INTO changes (id, scope, kind, project, photo, at)
        VALUES ('new', '${OLD}', 'phone-marks', '${P}', '${ONE}', ${later})`)
      expect(await otherLibraries()).toHaveLength(1)
      await takeOverLibrary(OLD)
      const ratings = (rows: typeof before) =>
        Object.fromEntries(rows.map(({ title, name, rating }) => [`${title} ${name}`, rating]))
      expect(ratings(photosOf('second account'))).toEqual({
        ...ratings(before),
        [`Deleted ${ONE.slice(0, 4)}.jpg`]: 1,
      })
    })
  })

  it('sends a flag from there with its own time, next to a later star of this account', async () => {
    const first = await start(phone, server)
    const [{ scope }] = await first.otherLibraries()
    await first.takeOverLibrary(scope)
    const [{ project, photo }] = phone.rows<{ project: string; photo: string }>(
      `SELECT i.project, i.photo FROM inProjects i JOIN photos ON photos.id = i.photo
       WHERE photos.scope = 'second account'`
    )
    server.project(project)
    server.photo(photo, JUNE, { project })
    // It has arrived without a star.
    phone.db.exec(`DELETE FROM changes WHERE scope = 'second account';
      UPDATE inProjects SET rating = NULL, editsJson = NULL WHERE project = '${project}';
      UPDATE projects SET confirmed = 1 WHERE id = '${project}'`)
    const later = () => new Promise((done) => setTimeout(done, 5))
    await later()

    phone.scope = scope
    phone.rules = [ruleFor(P)]
    const back = await start(phone, server)
    await back.ask(...mark(P, [ONE], { picked: true }))
    const [{ at }] = phone.rows<{ at: number }>(
      "SELECT at FROM changes WHERE kind = 'phone-marks' AND scope = ? AND photo = ?",
      scope,
      ONE
    )
    await later()
    // The row is newer than its flag now.
    await back.ask(...edit(P, ONE, GRAIN))

    phone.scope = 'second account'
    phone.rules = []
    const mine = await start(phone, server)
    await later()
    const setOnServer = (value: number) =>
      phone.db.prepare('UPDATE photos SET onServer = ? WHERE id = ?').run(value, photo)
    setOnServer(0)
    await mine.ask(...mark(project, [photo], { rating: 3 }))
    await mine.takeOverLibrary(scope)
    setOnServer(1)
    server.calls.length = 0
    await mine.sendLibrary()
    expect(server.marks(project, photo)).toMatchObject({
      rating: 3,
      flag: 'picked',
      edits: { quick_fix: GRAIN },
    })
    const said = server
      .asked('POST', /device-changes/)
      .flatMap(({ body }) => body.photos as { marks?: { changed_at: string; now: object } }[])
    expect(
      said.flatMap(({ marks }) =>
        marks && 'flag' in marks.now ? [Date.parse(marks.changed_at)] : []
      )
    ).toEqual([at])
    expect(changes().filter((change) => change.project === project)).toEqual([])
  })
})

describe('the library of the phone, which never had an account', () => {
  const left = () =>
    ['photos', 'projects', 'changes', 'facts'].flatMap((table) =>
      phone.rows(`SELECT * FROM ${table} WHERE scope = ''`)
    )

  beforeEach(async () => {
    phone.scope = ''
    phone.photo({ id: ONE, scope: '', sha256: 'one' })
    phone.db
      .exec(`INSERT INTO projects (id, scope, title, createdAt) VALUES ('${Q}', '', 'Mine', 1);
      INSERT INTO inProjects (project, photo) VALUES ('${Q}', '${ONE}')`)
    const { ask } = await start(phone, server)
    await ask(...mark(Q, [ONE], { rating: 5 }))
    phone.scope = 'server account'
  })

  it('sends nothing before the answer, and is all there if it is kept apart', async () => {
    const before = left()
    const first = await start(phone, server)
    await first.sendLibrary()
    expect(server.projects.has(Q)).toBe(false)
    expect((await first.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
    await first.leaveLibrary('')
    await first.sendLibrary()
    expect(server.projects.has(Q)).toBe(false)
    expect(left()).toEqual(before)
    // This account can still take it over, and is not asked again.
    expect(await first.otherLibraries()).toMatchObject([{ scope: '', apart: true }])
  })

  it.each([
    ['into an empty library', false],
    ['into one with the same photo', true],
  ])('belongs to one account once it is taken over %s', async (_, hasPhoto) => {
    if (hasPhoto) phone.photo({ id: TWO, scope: 'server account', sha256: 'one' })
    const first = await start(phone, server)
    await first.takeOverLibrary('')
    const list = (await first.ask('/v1/image-hub/assets?mode=all')).body
    expect(list.total).toBe(1)
    expect(list.assets[0]).toMatchObject({ asset_id: hasPhoto ? TWO : ONE, rating: 5 })
    const [project] = list.assets[0].projects
    expect(phone.rulesTaken).toHaveLength(1)
    expect(phone.rulesTaken[0]).toMatchObject({ [Q]: project.project_id })
    // Neither the phone without an account nor the next account has anything of it.
    expect(left()).toEqual([])
    phone.scope = 'server other'
    const next = await start(phone, server, 'other', 'other@example.com')
    expect(await next.otherLibraries()).toEqual([])
    phone.scope = ''
    const alone = await start(phone, server)
    expect((await alone.ask('/v1/projects')).body).toEqual([])
  })

  it.each([
    ['into an empty library', false],
    ['into one with the same photo', true],
  ])('leaves out what the user has removed from Arciva, taken over %s', async (_, hasPhoto) => {
    phone.scope = ''
    const alone = await start(phone, server)
    await alone.setRemoved([ONE], true)
    expect((await alone.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
    expect((await alone.ask(`/v1/projects/${Q}/assets`)).body).toEqual([])
    phone.scope = 'server account'
    if (hasPhoto) phone.photo({ id: TWO, scope: 'server account', sha256: 'one' })
    const first = await start(phone, server)
    await first.takeOverLibrary('')
    expect((await first.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
    const [removed] = await first.photosInState('removed')
    expect(removed).toMatchObject({ changed: true })
    // Its stars were not lost.
    await first.setRemoved([removed.id], false)
    expect(phone.rows('SELECT rating FROM inProjects WHERE photo = ?', removed.id)).toEqual([
      { rating: 5 },
    ])
    expect((await first.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(1)
  })

  it.each([
    ['into an empty library', false],
    ['into one with the same photo', true],
  ])('leaves out a project that is gone, taken over %s', async (_, hasPhoto) => {
    phone.db.exec(`UPDATE projects SET gone = 1, confirmed = 1 WHERE id = '${Q}';
      DELETE FROM changes WHERE scope = ''`)
    phone.scope = ''
    const alone = await start(phone, server)
    await alone.ask('/v1/projects', 'POST', { title: 'Also mine' })
    phone.scope = 'server account'
    if (hasPhoto) phone.photo({ id: TWO, scope: 'server account', sha256: 'one' })
    const first = await start(phone, server)
    await first.takeOverLibrary('')
    await first.sendLibrary()
    expect((await first.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(1)
    const { body } = await first.ask('/v1/projects')
    const titles = body.map(({ title }: { title: string }) => title)
    expect(titles).toContain('Also mine')
    expect(titles).not.toContain('Mine')
  })

  it('only offers to bring a removed photo back while its file is there', async () => {
    phone.scope = ''
    const alone = await start(phone, server)
    await alone.setRemoved([ONE], true)
    phone.withoutFile.add(ONE)
    expect(await alone.photosInState('removed')).toEqual([])
    phone.withoutFile.clear()
    expect(await alone.photosInState('removed')).toMatchObject([{ id: ONE }])
  })

  it('hears of removed photos before the question, also if the library broke before', async () => {
    phone.db.exec('DELETE FROM changes; DELETE FROM inProjects; DELETE FROM projects')
    phone.db.exec('DELETE FROM photos')
    phone.lost = () => {
      phone.lost = null
      phone.photo({ id: ONE, scope: '', state: 'removed' })
    }
    const first = await start(phone, server)
    expect(await first.otherLibraries()).toMatchObject([{ scope: '' }])
    await first.takeOverLibrary('')
    expect(phone.rows('SELECT scope, state FROM photos')).toEqual([
      { scope: 'server account', state: 'removed' },
    ])
  })

  it('brings its rules later if the app ends before', async () => {
    const first = await start(phone, server)
    const taken = phone.rulesTaken
    // The page of a newer server in an app that does not know it, or an app that has ended.
    phone.rulesTaken = null as never
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await first.takeOverLibrary('')
    phone.rulesTaken = taken
    await start(phone, server)
    expect(taken).toEqual([{ [Q]: Q }])
    await start(phone, server)
    expect(taken).toHaveLength(1)
  })

  it('is asked about again if the phone was used without an account once more', async () => {
    phone.photo({ id: TWO, scope: 'server account', sha256: 'one' })
    const first = await start(phone, server)
    await first.takeOverLibrary('')
    phone.photo({ id: THREE, scope: '', sha256: 'three' })
    // Also with a clock that was wrong.
    phone.db.exec(
      `INSERT INTO projects (id, scope, title, createdAt) VALUES ('${P}', '', 'New', 1);
       INSERT INTO inProjects (project, photo, rating, updatedAt) VALUES ('${P}', '${THREE}', 3, 2)`
    )
    const again = await start(phone, server)
    expect(await again.otherLibraries()).toMatchObject([{ scope: '', apart: false, photos: 1 }])
    await again.takeOverLibrary('')
    const { assets } = (await again.ask('/v1/image-hub/assets?mode=all')).body
    expect(assets.map(({ rating }: { rating: number }) => rating).sort()).toEqual([3, 5])
  })
})

describe('switching between Phone and Cloud without logging out', () => {
  // The gallery has one file. Each library has its own ID for it.
  const place = (id: string) =>
    phone.db
      .prepare("INSERT OR REPLACE INTO places (photo, volume, mediaId) VALUES (?, 'v', 1)")
      .run(id)
  const openPhone = async () => {
    phone.scope = ''
    const page = await loadPage(phone)
    const { body } = await page.ask('/auth/me')
    expect(body.id).toBe('this-phone')
    await page.openLibrary(body.id, body.email)
    await page.lookAtGallery()
    return page
  }

  it('only reassigns and removes the place in the active account', async () => {
    phone.photo({ id: ONE })
    phone.photo({ id: TWO, scope: '' })
    phone.photo({ id: THREE, scope: 'server other' })
    for (const id of [ONE, TWO, THREE]) place(id)
    const cloud = await start(phone, server)
    const replacement = idOf('4444')
    phone.photo({ id: replacement })
    place(replacement)
    expect(await cloud.galleryIdOf(ONE)).toBeNull()
    expect(await cloud.galleryIdOf(replacement)).toBe('image/1')
    phone.uploaded(replacement, ONE)
    expect(await cloud.galleryIdOf(ONE)).toBe('image/1')
    await cloud.partLibrary('remove')
    expect(phone.rows('SELECT photo FROM places ORDER BY photo')).toEqual([
      { photo: TWO },
      { photo: THREE },
    ])
  })

  it.each([false, true])(
    'keeps edits on the phone, even after another login (removed: %s)',
    async (removed) => {
      const file = { name: 'camera.jpg', sha256: 'same', taken: JUNE }
      server.photo(ONE, JUNE, { sha: file.sha256, project: P, rating: 2 })
      phone.photo({ ...file, id: ONE, onServer: true })
      place(ONE)
      const cloud = await start(phone, server)
      expect(await cloud.galleryIdOf(ONE)).toBe('image/1')

      server.offline = true
      const requests = vi.spyOn(globalThis, 'fetch')
      phone.photo({ ...file, id: TWO, scope: '', rule: 'first', sha256: null })
      place(TWO)
      const local = await openPhone()
      expect(await local.galleryIdOf(ONE)).toBeNull()
      expect(await local.galleryIdOf(TWO)).toBe('image/1')
      const projects = (await local.ask('/v1/projects')).body
      expect(projects).toMatchObject([{ title: 'Phone photos', asset_count: 1 }])
      const project = projects[0].id
      const assets = `/v1/projects/${project}/assets`
      expect((await local.ask(assets)).body).toMatchObject([{ id: TWO, rating: 0, on_phone: true }])
      await local.ask(...mark(project, [TWO], { rating: 5 }))
      await local.ask(...edit(project, TWO, GRAIN))
      if (removed) await local.setRemoved([TWO], true)
      await local.sendLibrary()
      expect(requests).not.toHaveBeenCalled()

      server.offline = false
      phone.scope = 'server account'
      const back = await start(phone, server)
      await back.sendLibrary()
      expect(await back.galleryIdOf(ONE)).toBe('image/1')
      expect(await back.galleryIdOf(TWO)).toBeNull()
      expect((await back.ask('/v1/projects')).body).toMatchObject([{ id: P }])
      expect(server.marks(P, ONE)).toMatchObject({ rating: 2, edits: null })
      expect(await back.photosInState('removed')).toEqual([])

      server.projects.clear()
      server.photos.clear()
      phone.scope = 'server other'
      const other = await start(phone, server, 'other', 'other@example.com')
      await other.sendLibrary()
      expect((await other.ask('/v1/projects')).body).toEqual([])
      expect((await other.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)
      expect(server.calls.filter(({ method }) => method !== 'GET')).toEqual([])
      expect(phone.rulesTaken).toEqual([])

      const again = await openPhone()
      if (removed) {
        expect((await again.ask(assets)).body).toEqual([])
        await again.setRemoved([TWO], false)
      }
      expect(await again.galleryIdOf(TWO)).toBe('image/1')
      expect((await again.ask(assets)).body).toMatchObject([
        { id: TWO, rating: 5, metadata_state: { edits: { quick_fix: GRAIN } } },
      ])
    }
  )
})

describe('a logout', () => {
  const counts = (where: string) =>
    ['photos', 'projects', 'changes', 'facts'].map(
      (table) => phone.rows(`SELECT 1 FROM ${table} WHERE ${where}`).length
    )
  beforeEach(() => {
    phone.photo({ id: ONE, rule: 'camera' })
    phone.rules = [ruleFor(P)]
  })
  const rated = async () => {
    const page = await start(phone, server)
    await page.ask(...mark(P, [ONE], { rating: 5 }))
    return page
  }

  it('says what only this phone has', async () => {
    const { beforeLogout } = await rated()
    expect(await beforeLogout()).toEqual({ photos: 1, unsent: 1, canStay: true })
  })

  it('can leave the library to the phone, and only the same account gets it back', async () => {
    const page = await rated()
    phone.db.exec(`INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
      VALUES ('wait', 'server account', 'edits', '${P}', '${TWO}', '{}', 1)`)
    await page.partLibrary('phone')
    phone.scope = ''
    const alone = await start(phone, server)
    const list = (await alone.ask('/v1/image-hub/assets?mode=all')).body.assets
    expect(list).toMatchObject([{ asset_id: ONE, rating: 5 }])
    await alone.ask(...mark(P, [ONE], { rating: 3 }))
    // About a photo of the server, which the phone alone would refuse.
    expect(phone.rows("SELECT id FROM changes WHERE scope = 'server account'")).toEqual([
      { id: 'wait' },
    ])

    phone.scope = 'server other'
    const next = await start(phone, server, 'other', 'other@example.com')
    expect(await next.otherLibraries()).toEqual([])
    await expect(next.takeOverLibrary('')).rejects.toThrow()
    expect((await next.beforeLogout())?.canStay).toBe(false)
    expect((await next.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(0)

    phone.scope = 'server account'
    const back = await start(phone, server)
    expect((await back.ask('/v1/image-hub/assets?mode=all')).body.assets).toMatchObject([
      { asset_id: ONE, rating: 3 },
    ])
    expect(counts("scope = ''")).toEqual([0, 0, 0, 0])
    expect(await back.otherLibraries()).toEqual([])
  })

  describe('that leaves photos to the phone which the server has', () => {
    const FREED = idOf('5555')
    const onServer = () => ({
      photos: phone.rows("SELECT id FROM photos WHERE scope = 'server account' AND onServer = 1"),
      projects: phone.rows("SELECT id FROM projects WHERE scope = 'server account' AND confirmed"),
    })
    const go = async () => {
      // Another device has rated both since the phone has sent them.
      server.photo(ONE, JUNE, { project: P, rating: 4, edits: { quick_fix: GRAIN } })
      server.photo(TWO, JUNE, { project: Q, flag: 'picked' })
      server.photo(FREED, JUNE, { project: P, rating: 1 })
      phone.photo({ id: TWO, onServer: true })
      phone.photo({ id: FREED, state: 'gone', onServer: true })
      const page = await rated()
      phone.db.exec(`DELETE FROM changes; UPDATE photos SET onServer = 1`)
      return page
    }
    beforeEach(() => server.project(Q, 'Wedding', { note: 'Church' }))
    const alone = async () => {
      phone.scope = ''
      const page = await start(phone, server)
      const photos = async (project: string) =>
        (await page.ask(`/v1/projects/${project}/assets?sort=added`)).body
      return { ...page, photos }
    }

    it('shows their projects, stars and edits as they are now', async () => {
      const page = await go()
      await page.bringHere()
      await page.partLibrary('phone')
      server.offline = true
      const { ask, photos } = await alone()
      const projects = (await ask('/v1/projects')).body as { title: string }[]
      expect(projects.sort((a, b) => a.title.localeCompare(b.title))).toMatchObject([
        { id: P, title: 'Trip', asset_count: 1 },
        { id: Q, title: 'Wedding', note: 'Church', asset_count: 1 },
      ])
      expect(await photos(P)).toMatchObject([
        { id: ONE, rating: 4, metadata_state: { edits: { quick_fix: GRAIN } } },
      ])
      expect(await photos(Q)).toMatchObject([{ id: TWO, picked: true }])
      // The one that is only on the server is neither shown nor missed.
      expect((await ask('/v1/image-hub/assets?mode=all')).body.total).toBe(2)
      expect(await page.photosInState('gone')).toEqual([])
    })

    it('knows afterwards what the server has, and only sends what is new', async () => {
      const page = await go()
      await page.bringHere()
      const before = onServer()
      expect(before.photos).toHaveLength(3)
      expect(before.projects).toHaveLength(2)
      await page.partLibrary('phone')
      const { ask } = await alone()
      await ask(...mark(P, [ONE], { rating: 2 }))
      server.calls.length = 0

      phone.scope = 'server account'
      const back = await start(phone, server)
      await back.sendLibrary()
      expect(onServer()).toEqual(before)
      expect(server.marks(P, ONE)).toMatchObject({ rating: 2, edits: { quick_fix: GRAIN } })
      expect(server.marks(Q, TWO)).toMatchObject({ rating: 0, flag: 'picked' })
      expect(server.asked('POST', /projects$|assets:link/)).toEqual([])
      expect((await back.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(3)
      expect(phone.rows("SELECT name FROM facts WHERE name LIKE 'was.%'")).toEqual([])
    })

    it('keeps what still waits here, and forgets what was taken out of a project', async () => {
      const page = await go()
      phone.db.exec(`INSERT INTO inProjects (project, photo, rating) VALUES ('${P}', '${TWO}', 5);
        INSERT INTO changes (id, scope, kind, project, photo, at)
        VALUES ('wait', 'server account', 'phone-marks', '${P}', '${ONE}', 1)`)
      await page.bringHere()
      expect(phone.rows(`SELECT rating, editsJson FROM inProjects WHERE photo = '${ONE}'`)).toEqual(
        [{ rating: 5, editsJson: JSON.stringify({ quick_fix: GRAIN }) }]
      )
      // Without a star, a color or an edit, it does not count as changed.
      expect(
        phone.rows(
          `SELECT project, rating, label, flag, editsJson FROM inProjects WHERE photo = '${TWO}'`
        )
      ).toEqual([{ project: Q, rating: null, label: null, flag: 'picked', editsJson: null }])
    })

    it('lets a card be imported into one of their projects, which is not made again', async () => {
      const page = await go()
      await page.bringHere()
      await page.partLibrary('phone')
      phone.photo({ id: THREE, rule: 'copies/Trip', scope: '' })
      phone.copies = [{ id: 'copies/Trip', project: P, title: 'Trip' }]
      await (await alone()).lookAtGallery()
      expect(phone.rows('SELECT kind, photo FROM changes')).toEqual([
        { kind: 'link', photo: THREE },
      ])

      phone.copies = []
      phone.scope = 'server account'
      const back = await start(phone, server)
      server.calls.length = 0
      await back.lookAtGallery()
      await back.sendLibrary()
      expect(server.asked('POST', /projects$/)).toEqual([])
      expect(phone.rows(`SELECT project FROM inProjects WHERE photo = '${THREE}'`)).toEqual([
        { project: P },
      ])
    })

    it('brings a star of a photo that was in no project', async () => {
      phone.rules = [ruleFor(P), { ...ruleFor(P), id: 'chats', project: null, title: null }]
      const page = await go()
      phone.photo({ id: THREE, rule: 'chats', onServer: true })
      server.photo(THREE, JUNE)
      await page.bringHere()
      await page.partLibrary('phone')
      const there = await alone()
      await there.lookAtGallery()
      const [{ project }] = phone.rows<{ project: string }>(
        `SELECT project FROM inProjects WHERE photo = '${THREE}'`
      )
      await there.ask(...mark(project, [THREE], { rating: 4 }))

      phone.scope = 'server account'
      const back = await start(phone, server)
      await back.lookAtGallery()
      await back.sendLibrary()
      expect(server.projects.get(project)?.title).toBe('Phone photos')
      expect(server.marks(project, THREE)).toMatchObject({ rating: 4 })
      expect(phone.rows('SELECT kind FROM changes')).toEqual([])

      // From now on, it is a project like the others, also if nothing in it has a star any more.
      await back.ask(...mark(project, [THREE], { rating: 0 }))
      await back.sendLibrary()
      const rows = () => phone.rows('SELECT id, title, confirmed FROM projects ORDER BY id')
      const before = rows()
      await back.bringHere()
      await back.partLibrary('phone')
      await (await alone()).lookAtGallery()
      phone.scope = 'server account'
      server.calls.length = 0
      const again = await start(phone, server)
      await again.sendLibrary()
      expect(server.asked('POST', /projects$/)).toEqual([])
      expect(rows()).toEqual(before)
    })

    it('comes back with its IDs, also if the gallery was looked at after a failed attempt', async () => {
      const page = await go()
      await page.bringHere()
      const before = onServer()
      await page.partLibrary('phone')
      await (await alone()).ask(...mark(P, [ONE], { rating: 2 }))

      phone.scope = 'server account'
      vi.spyOn(console, 'warn').mockImplementation(() => undefined)
      let broken = true
      beforeCall((_, { steps = [] }) => {
        if (
          broken &&
          steps.some(({ sql }: { sql: string }) => /^UPDATE photos SET scope/.test(sql))
        )
          throw new Error('No space')
      })
      const failed = await start(phone, server)
      // Nothing begins a second library meanwhile.
      expect(failed.currentLibrary()).toBeNull()
      // But another part of the app can have done it.
      const [again, other, FRESH] = ['6666', '7777', '8888'].map(idOf)
      phone.photo({ id: again, sha256: `sha-${ONE}`, rule: 'camera' })
      phone.photo({ id: other, sha256: null, name: '2222.jpg' })
      phone.photo({ id: FRESH, rule: 'camera' })
      phone.db
        .exec(`INSERT INTO places (photo, volume, mediaId) VALUES ('${again}', 'v', 1), ('${ONE}', 'v', 1);
        INSERT INTO inProjects (project, photo) VALUES ('${P}', '${again}'), ('${P}', '${FRESH}')`)

      broken = false
      server.calls.length = 0
      const back = await start(phone, server)
      await back.sendLibrary()
      expect(server.asked('POST', /projects$|assets:link/)).toEqual([])
      expect([...server.projects.values()].map(({ title }) => title)).toEqual(['Trip', 'Wedding'])
      expect(onServer()).toEqual(before)
      expect(server.marks(P, ONE)).toMatchObject({ rating: 2 })
      expect(phone.rows('SELECT photo FROM places')).toEqual([{ photo: ONE }])
      expect(
        phone.rows("SELECT id FROM photos WHERE scope = 'server account' AND onServer = 0")
      ).toEqual([{ id: FRESH }])
      expect(phone.rows("SELECT * FROM facts WHERE name LIKE 'take.%'")).toEqual([])
      expect(phone.rows("SELECT * FROM photos WHERE scope = ''")).toEqual([])
    })

    it.each([
      ['before the logout', ''],
      ['by the account', 'server account'],
    ])('comes back as one photo if its date was only read %s', async (_, read) => {
      const page = await go()
      await page.bringHere()
      await page.partLibrary('phone')
      await alone()
      phone.scope = 'server account'
      const again = idOf('6666')
      phone.photo({ id: again, sha256: null, name: `${ONE.slice(0, 4)}.jpg` })
      phone.db.exec(`UPDATE photos SET fileDate = taken, taken = ${Date.UTC(2026, 4, 1)}
          WHERE scope = '${read}';
        INSERT INTO places (photo, volume, mediaId, dated) VALUES ('${again}', 'v', 1, 1)`)
      await start(phone, server)
      expect(phone.rows('SELECT id FROM photos WHERE id IN (?, ?)', ONE, again)).toEqual([
        { id: ONE },
      ])
      const dated = read ? 0 : 1
      expect(phone.rows('SELECT photo, dated FROM places')).toEqual([{ photo: ONE, dated }])
    })

    it.each<[string, () => unknown]>([
      ['whose last photo was taken out', () => server.projects.get(P)!.photos.clear()],
      ['that is not in the list any more', () => server.projects.delete(P)],
      [
        'that is deleted right now',
        () => {
          const real = fetch
          vi.stubGlobal('fetch', async (url: string, init?: RequestInit) =>
            url.includes(`/projects/${P}/`) ? new Response(null, { status: 404 }) : real(url, init)
          )
        },
      ],
    ])('leaves no photo in a project %s', async (_, happens) => {
      const MINE = idOf('cccc')
      const page = await go()
      server.offline = true
      await page.ask('/v1/projects', 'POST', { id: MINE, title: 'Mine' })
      server.offline = false
      phone.db.exec(`INSERT INTO inProjects (project, photo) VALUES ('${MINE}', '${ONE}')`)
      happens()
      await page.bringHere()
      await page.partLibrary('phone')
      server.offline = true
      const { ask } = await alone()
      const { assets } = (await ask('/v1/image-hub/assets?mode=all')).body
      const { projects } = assets.find(({ asset_id }: { asset_id: string }) => asset_id === ONE)
      // What was made here and still waits is there.
      expect(projects.map(({ title }: { title: string }) => title)).toEqual(['Mine'])
      expect((await ask('/v1/projects')).body.map(({ title }: any) => title)).toContain('Wedding')
    })

    const wait = (kind: string, photo: string, data: object) =>
      phone.db
        .prepare(
          `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
           VALUES (?, 'server account', ?, ?, ?, ?, ?)`
        )
        .run(`${kind}-${photo}`, kind, P, photo, JSON.stringify(data), Date.now())

    it('shows what waited in the outbox, and a later change counts', async () => {
      const page = await go()
      const base = { rating: 4, color_label: 'None', flag: 'none' }
      wait('marks', ONE, { marks: { rating: 5 }, base })
      wait('edits', ONE, {
        adjustments: { exposure: 1 },
        base: { adjustments: GRAIN, turn: 0 },
      })
      // Not in the gallery any more, so it is only the business of the server.
      wait('marks', FREED, { marks: { rating: 2 } })
      await page.bringHere()
      await page.partLibrary('phone')
      server.offline = true
      const { ask, photos } = await alone()
      expect(await photos(P)).toMatchObject([
        { id: ONE, rating: 5, metadata_state: { edits: { quick_fix: { exposure: 1 } } } },
      ])
      await ask(...mark(P, [ONE], { rating: 3 }))

      server.offline = false
      phone.scope = 'server account'
      const back = await start(phone, server)
      await back.box.sendNow()
      await back.sendLibrary()
      expect(server.marks(P, ONE)).toMatchObject({
        rating: 3,
        edits: { quick_fix: { exposure: 1 } },
      })
      expect(server.marks(P, FREED)).toMatchObject({ rating: 2 })
      const sent = server.asked('POST', /device-changes/).flatMap(({ body }) => body.photos as any)
      expect(sent.find(({ edits }) => edits).edits).toMatchObject({ base: GRAIN })
      expect(phone.rows('SELECT kind FROM changes')).toEqual([])
    })

    it('keeps a change that arrives while the server is asked', async () => {
      const page = await go()
      wait('marks', ONE, { marks: { rating: 5 }, base: { rating: 4 } })
      const reading = page.bringHere()
      await vi.waitFor(() => expect(server.asked('GET', /projects$/).length).toBeGreaterThan(0))
      await reading
      phone.db.exec("DELETE FROM changes WHERE kind = 'marks'")
      await page.partLibrary('phone')
      expect(await (await alone()).photos(P)).toMatchObject([{ rating: 5 }])
    })

    it('takes other marks from the server than those that wait here', async () => {
      const page = await go()
      phone.db.exec(`UPDATE inProjects SET rating = 5 WHERE photo = '${ONE}'`)
      wait('phone-marks', ONE, { times: { rating: Date.now() } })
      server.marks(P, ONE)!.flag = 'picked'
      await page.bringHere()
      expect(phone.rows(`SELECT rating, flag FROM inProjects WHERE photo = '${ONE}'`)).toEqual([
        { rating: 5, flag: 'picked' },
      ])
    })

    it('has the edits as they fit to the file, if the server has turned the photo', async () => {
      const page = await go()
      server.turns.set(ONE, 1)
      server.marks(P, ONE)!.edits = { quick_fix: turned.server[0] }
      await page.bringHere()
      const [{ editsJson }] = phone.rows<{ editsJson: string }>(
        `SELECT editsJson FROM inProjects WHERE photo = '${ONE}'`
      )
      expect(JSON.parse(editsJson)).toEqual({ quick_fix: turned.phone })
    })

    it('changes nothing without an answer', async () => {
      const page = await go()
      const all = () => phone.rows('SELECT * FROM inProjects ORDER BY project, photo')
      const before = all()
      server.offline = true
      await expect(page.bringHere()).rejects.toThrow()
      expect(all()).toEqual(before)
    })
  })

  it('does not offer it if the phone has a library that was kept apart', async () => {
    phone.photo({ id: TWO, scope: '' })
    phone.db.exec(
      `INSERT INTO projects (id, scope, title, createdAt) VALUES ('${Q}', '', 'Mine', 1)`
    )
    const page = await rated()
    await page.leaveLibrary('')
    expect((await page.beforeLogout())?.canStay).toBe(false)
  })

  it('can remove the library, and nothing of others', async () => {
    phone.photo({ id: TWO, scope: 'server account2' })
    phone.photo({ id: THREE, scope: '' })
    phone.db.exec(
      `INSERT INTO projects (id, scope, title, createdAt) VALUES ('${Q}', '', 'Mine', 1)`
    )
    const page = await rated()
    // What the account has taken over goes as well.
    await page.takeOverLibrary('')
    phone.photo({ id: idOf('4444'), scope: '' })
    await page.partLibrary('remove')
    expect(counts("scope LIKE 'server account%' AND scope <> 'server account2'")).toEqual([
      0, 0, 0, 0,
    ])
    expect(phone.rows('SELECT * FROM inProjects')).toEqual([])
    expect(phone.rows('SELECT id FROM photos ORDER BY id')).toEqual([
      { id: TWO },
      { id: idOf('4444') },
    ])
  })
})

describe('the project that the app makes on a phone alone', () => {
  const project = () =>
    phone.rows<{ id: string; title: string; scope: string }>(
      'SELECT id, title, scope FROM projects'
    )
  beforeEach(() => {
    phone.scope = ''
    phone.photo({ id: ONE, rule: 'first' })
    phone.photo({ id: TWO, rule: null })
  })
  const alone = async () => {
    const page = await start(phone, server, 'this-phone')
    await page.lookAtGallery()
    return page
  }
  const login = () => {
    phone.scope = 'server account'
    phone.rulesOf = null
    return start(phone, server)
  }

  it('has the photos of all rules without one, and is made once', async () => {
    const page = await alone()
    await page.lookAtGallery()
    const [{ id, title }, ...more] = project()
    expect([title, more]).toEqual(['Phone photos', []])
    expect(phone.rows('SELECT project, photo FROM inProjects')).toEqual([
      { project: id, photo: ONE },
    ])
    phone.photo({ id: THREE, rule: 'mine' })
    phone.rules = [ruleFor(P, { id: 'mine', title: 'Trip' })]
    await page.lookAtGallery()
    expect(project().map(({ title }) => title)).toEqual(['Phone photos', 'Trip'])
  })

  it('leaves copies of a card in the project of their import, also after a login', async () => {
    phone.photo({ id: THREE, rule: 'copies/Trip' })
    phone.photo({ id: idOf('cccc'), rule: 'copies/Card' })
    phone.copies = [
      { id: 'copies/Trip', project: P, title: 'Trip' },
      { id: 'copies/Card', project: null, title: null },
    ]
    const page = await alone()
    await page.lookAtGallery()
    const inside = (title: string) =>
      phone
        .rows<{ photo: string }>(
          `SELECT i.photo FROM inProjects i JOIN projects p ON p.id = i.project
           WHERE p.title = ? ORDER BY i.photo`,
          title
        )
        .map(({ photo }) => photo)
    expect(inside('Trip')).toEqual([THREE])
    expect(inside('Phone photos')).toEqual([ONE, idOf('cccc')].sort())
    expect(phone.rows('SELECT kind, photo FROM changes ORDER BY kind')).toEqual([
      { kind: 'link', photo: THREE },
      { kind: 'project', photo: null },
    ])

    phone.copies = []
    const mine = await login()
    expect(await mine.otherLibraries()).toMatchObject([{ scope: '' }])
    await mine.takeOverLibrary('')
    phone.photo({ id: idOf('dddd') })
    await mine.lookAtGallery()
    expect(inside('Trip')).toEqual([THREE])
    await mine.sendLibrary()
    expect(server.projects.get(P)?.title).toBe('Trip')
    expect(server.projects.size).toBe(1)
  })

  it('is not made while the app sees no photos', async () => {
    phone.db.exec('DELETE FROM photos')
    await alone()
    expect(project()).toEqual([])
  })

  it('is no work of the user as long as nobody has touched it', async () => {
    await alone()
    const { otherLibraries } = await login()
    expect(await otherLibraries()).toEqual([])
  })

  type Change = (id: string) => readonly [url: string, method: string, body: object]
  it.each<[string, Change]>([
    ['a star', (id: string) => mark(id, [ONE], { rating: 4 })],
    ['a new name', (id: string) => [`/v1/projects/${id}`, 'PATCH', { title: 'Mine' }] as const],
  ])('counts with %s, and its rule leads to it', async (_, change) => {
    const page = await alone()
    const [{ id }] = project()
    await new Promise((later) => setTimeout(later, 5))
    await page.ask(...change(id))
    const mine = await login()
    expect(await mine.otherLibraries()).toMatchObject([{ scope: '' }])
    await mine.takeOverLibrary('')
    const [{ title }] = project()
    expect(phone.rulesTaken).toMatchObject([{ [id]: id }])
    expect(phone.ownTaken).toEqual([{ project: id, title }])
    await mine.sendLibrary()
    expect(server.projects.get(id)?.title).toBe(title)
  })

  type Page = Awaited<ReturnType<typeof start>>
  it.each<[string, string, (page: Page, project: string) => Promise<void>]>([
    [
      'a photo that the user has put there',
      TWO,
      async (page, id) => {
        const { status } = await page.ask(`/v1/projects/${id}/assets:link`, 'POST', {
          asset_ids: [TWO],
        })
        expect(status).toBe(200)
      },
    ],
    [
      'a card that was imported into it',
      THREE,
      async (page, id) => {
        phone.photo({ id: THREE, rule: 'copies/x' })
        phone.copies = [{ id: 'copies/x', project: id, title: 'Phone photos' }]
        await page.lookAtGallery()
        phone.copies = []
      },
    ],
  ])('arrives on the server with %s', async (_, photo, add) => {
    const page = await alone()
    const [{ id }] = project()
    await add(page, id)
    // The next look must not take it for one that nobody has touched either.
    await page.lookAtGallery()

    const mine = await login()
    expect(await mine.otherLibraries()).toMatchObject([{ scope: '' }])
    await mine.takeOverLibrary('')
    await expectOnServer(mine, id, photo)
  })

  it('arrives on the server after a logout, without a question', async () => {
    phone.db.exec('DELETE FROM photos')
    phone.scope = 'server account'
    phone.photo({ id: ONE, rule: 'first' })
    const before = await start(phone, server)
    await before.partLibrary('phone')
    phone.scope = ''
    phone.photo({ id: TWO, rule: null })
    const page = await alone()
    const [{ id }] = phone.rows<{ id: string }>("SELECT id FROM projects WHERE scope = ''")
    await page.ask(`/v1/projects/${id}/assets:link`, 'POST', { asset_ids: [TWO] })

    await expectOnServer(await login(), id, TWO)
  })

  /** The backup sends the photo as well. */
  async function expectOnServer(page: Page, id: string, photo: string) {
    await page.lookAtGallery()
    expect(
      phone.rows('SELECT 1 FROM inProjects WHERE project = ? AND photo = ?', id, photo)
    ).toHaveLength(1)
    server.photo(photo, JUNE)
    phone.uploaded(photo)
    await page.sendLibrary()
    expect(server.projects.get(id)?.title).toBe('Phone photos')
    expect(server.marks(id, photo)).toBeDefined()
    expect(changes()).toEqual([])
  }

  it('does not come along if only something else was made', async () => {
    const page = await alone()
    await page.ask('/v1/projects', 'POST', { id: Q, title: 'Trip' })
    const mine = await login()
    await mine.takeOverLibrary('')
    expect(project()).toEqual([{ id: Q, title: 'Trip', scope: 'server account' }])
    expect(phone.ownTaken).toEqual([])
  })
})
