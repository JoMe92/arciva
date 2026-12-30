import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'
import { beforeCall, edit, GRAIN, mark, ONE, P, Q, start, THREE, TWO } from './start'

/** Projects, stars and edits as a file, and back into a library. */

const [RED, BLUE, GREEN] = ['a', 'b', 'c'].map((digit) => digit.repeat(64))
const NOW = Date.UTC(2026, 6, 1)
let phone: FakePhone
let server: FakeServer

const load = async (account = 'this-phone') => {
  const page = await start(phone, server, account)
  const file = await import('../editsFile')
  const lib = () => page.currentLibrary()!
  const editsToSave = () => file.editsToSave(lib())
  const read = (text: string, now?: number) =>
    file.readEdits(lib(), file.parseEdits(text, now), () => page.lookAtGallery(), now)
  return { ...page, ...file, editsToSave, lib, read }
}
type Page = Awaited<ReturnType<typeof load>>
const rate = (page: Page, project: string, photo: string, rating: number) =>
  page.ask(...mark(project, [photo], { rating }))
const save = async (page: Page) => (await page.editsToSave())!
const links = () =>
  phone.rows(
    `SELECT p.title, photos.sha256, photos.state, i.rating, i.editsJson FROM inProjects i
     JOIN projects p ON p.id = i.project JOIN photos ON photos.id = i.photo ORDER BY sha256`
  )
const versions = () =>
  phone
    .rows<{ dataJson: string }>("SELECT dataJson FROM changes WHERE kind = 'version'")
    .map(({ dataJson }) => JSON.parse(dataJson) as { name: string; adjustments: object })
const edits = (value: object) => JSON.stringify({ quick_fix: value })
const setEdits = (photo: string, value: object, at: number) =>
  phone.db
    .prepare('UPDATE inProjects SET editsJson = ?, updatedAt = ? WHERE photo = ?')
    .run(edits(value), at, photo)
/** Rows of a file never stay where another library could find them. */
const nothingLeft = () => {
  for (const table of ['photos', 'projects', 'changes', 'facts'])
    expect(phone.rows(`SELECT * FROM ${table} WHERE scope = 'file'`)).toEqual([])
  expect(phone.rows("SELECT * FROM inProjects WHERE photo LIKE 'file/%'")).toEqual([])
}

/** A phone with a project of two photos. One has five stars and grain. */
async function used() {
  phone.photo({ id: ONE, sha256: RED })
  phone.photo({ id: TWO, sha256: BLUE })
  const page = await load()
  await page.ask('/v1/projects', 'POST', { id: P, title: 'Trip' })
  await page.ask(`/v1/projects/${P}/assets:link`, 'POST', { asset_ids: [ONE, TWO] })
  await rate(page, P, ONE, 5)
  setEdits(ONE, GRAIN, NOW)
  return page
}
const newPhone = () => {
  phone.remove()
  phone = new FakePhone('')
}

beforeEach(() => {
  phone = new FakePhone('')
  server = new FakeServer()
})
afterEach(() => {
  phone.remove()
  vi.unstubAllGlobals()
})

it('explains how to retry a refused original without claiming a file was saved', async () => {
  const page = await used()
  phone.db.exec('UPDATE photos SET sha256 = NULL')
  let denied = true
  beforeCall((method) => {
    if (method === 'checksum' && denied)
      throw new Error('Android does not let the app read the original photos.')
  })
  await expect(page.editsToSave()).rejects.toThrow('check photo access under App info')
  expect(phone.rows("SELECT * FROM facts WHERE name LIKE 'edits.%'")).toEqual([])
  denied = false
  phone.contents.set(ONE, RED)
  phone.contents.set(TWO, BLUE)
  expect((await save(page)).text).toContain(RED)
})

it('reopens manual brush masks and repairs without a server and can remove them again', async () => {
  const page = await used()
  const strokes = [{ points: [0.1, 0.2], radius: 0.02, hardness: 0.5, opacity: 1, erase: false }]
  const local = {
    layers: [
      {
        id: 'sky',
        name: 'Sky',
        enabled: true,
        opacity: 1,
        mask: [{ type: 'brush', strokes }],
        adjustments: { exposure: { exposure: -0.5 } },
      },
    ],
    retouch: [{ type: 'heal', strokes, offset: [0.1, 0], opacity: 1 }],
  }
  expect((await page.ask(...edit(P, TWO, local))).status).toBe(200)
  const again = await load()
  expect(JSON.parse(String(links()[1].editsJson))).toEqual({ quick_fix: local })
  expect((await again.ask(...edit(P, TWO, { layers: [], retouch: [] }))).status).toBe(200)
  expect(links()[1].editsJson).toBe('{}')
  expect(server.calls).toEqual([])
})

it('brings everything to another phone, also for photos that come later', async () => {
  const saved = await save(await used())
  expect(saved).toMatchObject({ photos: 2, left: 0 })
  newPhone()
  // The gallery has other IDs and names there.
  phone.photo({ id: THREE, sha256: RED, name: 'other.jpg' })
  const page = await load()
  expect(await page.read(saved.text)).toEqual({ photos: 2, missing: 1, left: 0 })
  expect(links()).toEqual([
    { title: 'Trip', sha256: RED, state: 'here', rating: 5, editsJson: edits(GRAIN) },
    { title: 'Trip', sha256: BLUE, state: 'gone', rating: null, editsJson: null },
  ])
  const [{ id }] = phone.rows<{ id: string }>('SELECT id FROM projects WHERE title = ?', 'Trip')
  const { body } = await page.ask(`/v1/projects/${id}/assets`)
  expect(body).toMatchObject([{ id: THREE, rating: 5 }])
  nothingLeft()
})

it('reads photos of the gallery that may be the same, and only those', async () => {
  const saved = await save(await used())
  newPhone()
  phone.photo({ id: THREE, sha256: null })
  phone.photo({ id: idOf('4444'), sha256: null, size: 77 })
  phone.contents.set(THREE, RED)
  await (await load()).read(saved.text)
  expect(phone.read).toEqual([THREE])
  expect(links()[0]).toMatchObject({ sha256: RED, state: 'here', rating: 5 })
})

it('changes nothing if the same file is read again', async () => {
  const page = await used()
  phone.db.exec(`INSERT INTO changes (id, scope, kind, project, photo, at)
    VALUES ('edits', '', 'phone-edits', '${P}', '${ONE}', ${NOW})`)
  await page.ask(`/v1/projects/${P}/assets/${ONE}/versions`, 'PUT', {
    name: 'First',
    adjustments: GRAIN,
  })
  const { text } = await save(page)
  const all = () =>
    ['photos', 'projects', 'inProjects', 'changes'].map((table) =>
      phone.rows(`SELECT * FROM ${table} ORDER BY 1, 2`)
    )
  const before = all()
  await page.read(text)
  expect(all()).toEqual(before)

  newPhone()
  const other = await load()
  await other.read(text)
  const first = all()
  await other.read(text)
  expect(all()).toEqual(first)
  expect(versions()).toEqual([{ name: 'First', adjustments: GRAIN }])
})

it('keeps what is newer here, and older edits as a version', async () => {
  const page = await used()
  const { text } = await save(page)
  const newer = { grain: { amount: 0.9 } }
  setEdits(ONE, newer, NOW + 1)
  await page.read(text)
  expect(links()[0]).toMatchObject({ editsJson: edits(newer) })
  expect(versions()).toEqual([])

  setEdits(ONE, newer, NOW - 1)
  await page.read(text)
  expect(links()[0]).toMatchObject({ editsJson: edits(GRAIN) })
  expect(versions()).toEqual([{ name: 'Before reading a file', adjustments: newer }])
})

it('brings what was never set here, also beside later stars', async () => {
  const page = await used()
  const { text } = await save(page)
  phone.db.exec(`UPDATE inProjects SET editsJson = NULL, rating = 2, updatedAt = ${NOW + 1e12}`)
  await page.read(text)
  expect(links()[0]).toMatchObject({ rating: 2, editsJson: edits(GRAIN) })
})

it('cannot win against later changes with a time in the future', async () => {
  const page = await used()
  setEdits(ONE, GRAIN, NOW + 1e12)
  const { text } = await save(page)
  setEdits(ONE, { grain: { amount: 0.9 } }, NOW + 5)
  await page.read(text, NOW)
  expect(links()[0]).toMatchObject({ editsJson: edits({ grain: { amount: 0.9 } }) })
})

it('puts "Phone photos" into the one of this phone', async () => {
  phone.photo({ id: ONE, sha256: RED, rule: 'first' })
  let page = await load()
  const [{ id }] = phone.rows<{ id: string }>('SELECT id FROM projects')
  await rate(page, id, ONE, 4)
  // A photo in it that nobody has touched is nothing to save.
  phone.photo({ id: TWO, sha256: BLUE, rule: 'first' })
  await page.lookAtGallery()
  const saved = await save(page)
  expect(saved.photos).toBe(1)
  for (const photo of [[], [{ id: THREE, sha256: RED, rule: 'first' }]]) {
    newPhone()
    photo.forEach((seed) => phone.photo(seed))
    page = await load()
    await page.read(saved.text)
    phone.photo({ id: Q, sha256: GREEN, rule: 'first' })
    await page.lookAtGallery()
    expect(phone.rows('SELECT title FROM projects')).toEqual([{ title: 'Phone photos' }])
    expect(links()[0]).toMatchObject({ sha256: RED, rating: 4 })
  }
})

it('does not bring back a photo that was removed from Arciva here', async () => {
  const page = await used()
  const { text } = await save(page)
  await rate(page, P, ONE, 1)
  phone.db.exec(`UPDATE photos SET state = 'removed' WHERE id = '${ONE}'`)
  await page.read(text)
  expect(links()[0]).toMatchObject({ sha256: RED, state: 'removed' })
})

it('says nothing about accounts, servers and places', async () => {
  const page = await used()
  phone.db.exec(`INSERT INTO facts (scope, name, value) VALUES ('', 'login', 'secret mark'),
    ('', 'owner', 'server account');
    INSERT INTO places (photo, volume, mediaId, folder, name) VALUES ('${ONE}', 'v', 1, 'DCIM/Secret', 'x')`)
  const { text } = await save(page)
  expect(text).not.toMatch(/secret|server|account|DCIM|"volume"|"scope"/i)
  expect(Object.keys(JSON.parse(text))).toEqual([
    'format',
    'version',
    'saved',
    'photos',
    'projects',
    'looks',
  ])
})

it('has nothing to save on a phone where nobody has done anything', async () => {
  phone.photo({ id: ONE, sha256: RED, rule: 'first' })
  expect(await (await load()).editsToSave()).toBeNull()
})

it('leaves out edits that need a file of a server', async () => {
  const page = await used()
  setEdits(ONE, { retouch: [{ type: 'patch', image: RED }] }, NOW)
  const { text } = await save(page)
  newPhone()
  expect(await (await load()).read(text)).toMatchObject({ left: 1 })
  expect(links()[0]).toMatchObject({ rating: 5, editsJson: null })
})

describe('a file that is not as it should be', () => {
  type Content = Record<string, any>
  const changes: [string, (file: Content) => unknown][] = [
    ['another format', (file) => (file.format = 'x')],
    ['no photos', (file) => delete file.photos],
    ['a checksum that is none', (file) => (file.photos[0].sha256 = "' OR 1")],
    ['a photo twice', (file) => (file.photos[1].sha256 = RED)],
    ['a photo that is not there', (file) => (file.projects[0].photos[0].photo = 7)],
    ['the same photo twice in a project', (file) => (file.projects[0].photos[1].photo = 0)],
    ['too many stars', (file) => (file.projects[0].photos[0].rating = 6)],
    ['a text as stars', (file) => (file.projects[0].photos[0].rating = '5')],
    ['an unknown label', (file) => (file.projects[0].photos[0].label = 'x')],
    ['an unknown flag', (file) => (file.projects[0].photos[0].flag = 'x')],
    ['edits that are a list', (file) => (file.projects[0].photos[0].edits = [])],
    [
      'edits without an end',
      (file) =>
        (file.projects[0].photos[0].edits = JSON.parse('{"a":'.repeat(40) + '1' + '}'.repeat(40))),
    ],
    ['a wrong project', (file) => (file.projects[0].id = '../../x')],
    ['a very long title', (file) => (file.projects[0].title = 'x'.repeat(2_000))],
    ['a negative time', (file) => (file.projects[0].updated = -1)],
    ['a version without edits', (file) => (file.projects[0].photos[0].versions = [{ name: 'x' }])],
    ['a look without a name', (file) => (file.looks = [{ data: { adjustments: {} }, at: 1 }])],
  ]
  it.each(changes)('changes nothing with %s', async (_, change) => {
    const page = await used()
    const { text } = await save(page)
    const file = JSON.parse(text) as Content
    change(file)
    expect(() => page.parseEdits(JSON.stringify(file))).toThrow(/Nothing was changed\.$/)
  })

  it('changes nothing if it is cut off, empty or no JSON', async () => {
    const page = await used()
    const { text } = await save(page)
    for (const content of ['', 'null', '[]', '\u0000', text.slice(0, -5)])
      expect(() => page.parseEdits(content)).toThrow(/Nothing was changed\.$/)
  })

  it('asks for an update if a newer app has saved it', async () => {
    const page = await used()
    const file = JSON.parse((await save(page)).text) as Content
    file.version = 2
    expect(() => page.parseEdits(JSON.stringify(file))).toThrow(/Update the app/)
  })

  it('changes nothing if the phone cannot write', async () => {
    const page = await used()
    const { text } = await save(page)
    const before = links()
    setEdits(ONE, {}, 1)
    phone.failure = new Error('full')
    await expect(page.read(text)).rejects.toThrow('full')
    phone.failure = null
    expect(before).not.toEqual(links())
    nothingLeft()
  })
})

it('reminds at the first edit, and a month later only if there is something new', async () => {
  phone.photo({ id: ONE, sha256: RED })
  const page = await load()
  const day = 86_400_000
  const { editsState } = await import('../editsFile')
  const state = (now: number) => editsState(page.lib(), now)
  expect(await state(NOW)).toEqual({ saved: null, hasNew: false, remind: false })
  await page.ask('/v1/projects', 'POST', { id: P, title: 'Trip' })
  await page.ask(`/v1/projects/${P}/assets:link`, 'POST', { asset_ids: [ONE] })
  setEdits(ONE, GRAIN, NOW)
  expect(await state(NOW)).toMatchObject({ hasNew: true, remind: true })
  await page.noteAsked(page.lib(), NOW)
  expect(await state(NOW + day)).toMatchObject({ hasNew: true, remind: false })
  expect(await state(NOW + 31 * day)).toMatchObject({ remind: true })
  await page.noteSaved(page.lib(), NOW + 31 * day)
  expect(await state(NOW + 90 * day)).toMatchObject({ hasNew: false, remind: false })
  setEdits(ONE, {}, NOW + 32 * day)
  expect(await state(NOW + 40 * day)).toMatchObject({ hasNew: true, remind: false })
  expect(await state(NOW + 90 * day)).toMatchObject({ remind: true })
})

it('does not remind of what it has just read from a file', async () => {
  const { text } = await save(await used())
  const { saved } = JSON.parse(text) as { saved: number }
  newPhone()
  phone.photo({ id: ONE, sha256: RED })
  const page = await load()
  const state = () => page.editsState(page.lib())
  await page.read(text)
  expect(await state()).toEqual({ saved, hasNew: false, remind: false })
  setEdits(ONE, {}, saved + 1)
  expect(await state()).toMatchObject({ hasNew: true })
})

it('still reminds of what was here before a file was read', async () => {
  const page = await used()
  await page.read((await save(page)).text)
  expect(await page.editsState(page.lib())).toEqual({ saved: null, hasNew: true, remind: true })
})

it('neither saves nor changes anything of another account', async () => {
  const { text } = await save(await used())
  phone.remove()
  phone = new FakePhone('server account')
  phone.photo({ id: TWO, scope: 'server other', sha256: RED, name: 'secret.jpg' })
  phone.db.exec(`INSERT INTO projects (id, scope, title, createdAt, updatedAt, confirmed, gone)
    VALUES ('${Q}', 'server other', 'Secret', 1, 1, 0, 0);
    INSERT INTO inProjects (project, photo, rating, updatedAt) VALUES ('${Q}', '${TWO}', 2, 1)`)
  const others = () => [
    phone.rows("SELECT * FROM photos WHERE scope = 'server other'"),
    phone.rows("SELECT * FROM projects WHERE scope = 'server other'"),
    phone.rows('SELECT * FROM inProjects WHERE photo = ?', TWO),
  ]
  const before = others()
  phone.photo({ id: ONE, sha256: RED })
  const page = await load('account')
  expect(await page.editsToSave()).toBeNull()
  expect(await page.editsState(page.lib())).toMatchObject({ hasNew: false })
  await page.read(text)
  expect(others()).toEqual(before)
  expect((await save(page)).text).not.toMatch(/secret/i)
  expect(phone.rows('SELECT rating FROM inProjects WHERE photo = ?', ONE)).toEqual([{ rating: 5 }])
})

describe('what comes from a file', () => {
  const MARKED = { rating: null, label: 'Red', flag: 'picked' }
  /** Only the label and the flag, which were set on another day. */
  async function marked() {
    const page = await used()
    phone.db
      .prepare(
        'UPDATE inProjects SET rating = NULL, label = ?, flag = ?, updatedAt = ? WHERE photo = ?'
      )
      .run(MARKED.label, MARKED.flag, NOW, ONE)
    return (await save(page)).text
  }
  /** The account takes the library over, and its photo is on the server. */
  async function login() {
    phone.scope = 'server account'
    const page = await load('account')
    await page.takeOverLibrary('')
    const [{ project }] = phone.rows<{ project: string }>(
      'SELECT project FROM inProjects WHERE photo = ?',
      ONE
    )
    server.project(project)
    server.photo(ONE, NOW, { project, sha: RED })
    phone.db.prepare('UPDATE photos SET onServer = 1 WHERE id = ?').run(ONE)
    return { page, project }
  }

  it('reaches the server with its own time, next to a later star', async () => {
    const text = await marked()
    const page = await load()
    phone.db.exec(`UPDATE inProjects SET label = NULL, flag = NULL, editsJson = NULL;
      DELETE FROM changes WHERE kind IN ('phone-marks', 'phone-edits')`)
    await rate(page, P, ONE, 3)
    await page.read(text)
    const { page: mine, project } = await login()
    await mine.sendLibrary()
    expect(server.marks(project, ONE)).toMatchObject({
      rating: 3,
      color_label: 'Red',
      flag: 'picked',
      edits: { quick_fix: GRAIN },
    })
    const said = server
      .asked('POST', /device-changes/)
      .flatMap(({ body }) => body.photos as { marks?: { changed_at: string; now: object } }[])
    expect(said.find(({ marks }) => marks && 'flag' in marks.now)?.marks?.changed_at).toBe(
      new Date(NOW).toISOString()
    )
    expect(
      phone.rows("SELECT kind FROM changes WHERE kind IN ('phone-marks', 'phone-edits')")
    ).toEqual([])
  })

  it('replaces nothing that somebody has said later on the server', async () => {
    const text = await marked()
    const page = await load()
    phone.db.exec(`UPDATE inProjects SET label = NULL, flag = NULL, editsJson = NULL;
      DELETE FROM changes WHERE kind IN ('phone-marks', 'phone-edits')`)
    await rate(page, P, ONE, 3)
    await page.read(text)
    const { page: mine, project } = await login()
    Object.assign(server.marks(project, ONE)!, { color_label: 'Blue' })
    server.projects.get(project)!.markedAt.set(ONE, NOW + 1)
    await mine.sendLibrary()
    expect(server.marks(project, ONE)).toMatchObject({
      rating: 3,
      color_label: 'Blue',
      flag: 'picked',
    })
  })

  it('does not put a photo back that was taken out of the project', async () => {
    const page = await used()
    await page.ask(...mark(P, [ONE], { rating: 5 }))
    const { text } = await save(page)
    await page.ask(`/v1/projects/${P}/assets:remove`, 'POST', { asset_ids: [ONE] })
    const state = () => [
      phone.rows('SELECT project, photo FROM inProjects ORDER BY photo'),
      phone.rows('SELECT kind, project, photo, at FROM changes ORDER BY kind, photo'),
      phone.rows("SELECT name, value FROM facts WHERE name LIKE 'left/%'"),
    ]
    const before = state()
    await page.read(text)
    expect(state()).toEqual(before)
    await page.ask(`/v1/projects/${P}/assets:restore`, 'POST', { asset_ids: [ONE] })
    expect(
      phone.rows('SELECT kind FROM changes WHERE photo = ? GROUP BY kind HAVING count(*) > 1', ONE)
    ).toEqual([])
    expect(phone.rows("SELECT name FROM facts WHERE name LIKE 'left/%'")).toEqual([])
    expect(links()).toContainEqual(expect.objectContaining({ sha256: RED, rating: 5 }))
  })

  it('brings back a project that was deleted here', async () => {
    const page = await used()
    const { text } = await save(page)
    await page.ask(`/v1/projects/${P}/assets:remove`, 'POST', { asset_ids: [TWO] })
    const { status } = await page.ask(`/v1/projects/${P}`, 'DELETE', { confirm_title: 'Trip' })
    expect(status).toBeLessThan(300)
    await page.read(text)
    expect(links().map(({ sha256 }) => sha256)).toEqual([RED, BLUE])
  })
})

describe('a project that the server has deleted', () => {
  const titles = (text: string) =>
    (
      JSON.parse(text) as { projects: { title: string; photos: { rating: number }[] }[] }
    ).projects.map(({ title, photos }) => [title, photos.map(({ rating }) => rating)])
  const gone = async () => {
    const page = await used()
    await page.ask('/v1/projects', 'POST', { id: Q, title: 'Still there' })
    phone.db.exec(`UPDATE projects SET gone = 1 WHERE id = '${P}'; DELETE FROM changes`)
    return page
  }

  it('is not in the file, and nothing reminds of it', async () => {
    const page = await gone()
    expect(titles((await save(page)).text)).toEqual([['Still there', []]])
    expect(await page.editsState(page.lib())).toMatchObject({ hasNew: false, remind: false })
  })

  it('is there with the photos that have changes which never reached the server', async () => {
    const page = await gone()
    phone.db.exec(`INSERT INTO changes (id, scope, kind, project, photo, at)
      VALUES ('waits', '', 'phone-marks', '${P}', '${ONE}', ${NOW})`)
    expect(titles((await save(page)).text)).toEqual([
      ['Trip', [5]],
      ['Still there', []],
    ])
    expect(await page.editsState(page.lib())).toMatchObject({ hasNew: true })
  })

  it('leaves such changes to another project of the photo', async () => {
    const page = await gone()
    phone.db.exec(`INSERT INTO changes (id, scope, kind, project, photo, at)
      VALUES ('waits', '', 'phone-marks', '${P}', '${ONE}', ${NOW})`)
    await page.ask(`/v1/projects/${Q}/assets:link`, 'POST', { asset_ids: [ONE] })
    expect(titles((await save(page)).text)).toEqual([['Still there', [5]]])
  })
})

describe('edits that make no sense', () => {
  const SENSELESS = { exposure: { exposure: 'much' }, grain: { amount: 'some' } }
  /** The file of `used`, with other edits of its first photo. */
  const withEdits = async (value: object) => {
    const file = JSON.parse((await save(await used())).text) as {
      projects: { photos: { rating: number; edits: object }[] }[]
    }
    file.projects[0].photos.find(({ rating }) => rating)!.edits = value
    return JSON.stringify(file)
  }

  it.each([
    { crop: 5 },
    { layers: {} },
    { layers: [null] },
    { layers: [{ mask: 5 }] },
    { layers: [{ mask: [], adjustments: { pointColors: [null] } }] },
    { pointColors: [null] },
    { retouch: ['x'] },
  ])('are refused with the file if the editor would stop at %j', async (value) => {
    const text = await withEdits(value)
    const { parseEdits } = await import('../editsFile')
    expect(() => parseEdits(text)).toThrow(/Nothing was changed\.$/)
  })

  it('count as none in the editor, and stop neither the lists nor what else is sent', async () => {
    const text = await withEdits(SENSELESS)
    newPhone()
    phone.photo({ id: ONE, sha256: RED })
    phone.photo({ id: TWO, sha256: BLUE })
    const alone = await load()
    await alone.read(text)
    const [{ id }] = phone.rows<{ id: string }>("SELECT id FROM projects WHERE title = 'Trip'")
    await alone.ask(...edit(id, TWO, GRAIN))
    expect((await alone.ask(`/v1/projects/${id}/assets`)).body).toHaveLength(2)
    const { quickFixStateFromApi } = await import('../../../features/workspace/quickFixState')
    expect(quickFixStateFromApi(SENSELESS)).toEqual(quickFixStateFromApi({}))

    phone.scope = 'server account'
    const mine = await load('account')
    await mine.takeOverLibrary('')
    const [{ project }] = phone.rows<{ project: string }>('SELECT DISTINCT project FROM inProjects')
    server.project(project)
    for (const [photo, sha] of [
      [ONE, RED],
      [TWO, BLUE],
    ])
      server.photo(photo, NOW, { project, sha })
    phone.db.exec('UPDATE photos SET onServer = 1')
    server.refuses = /"much"/
    await mine.sendLibrary()
    expect(server.marks(project, TWO)?.edits).toEqual({ quick_fix: GRAIN })
    expect(await mine.waitingChanges()).toMatchObject([{ photo: ONE, reason: 'refused' }])
  })
})
