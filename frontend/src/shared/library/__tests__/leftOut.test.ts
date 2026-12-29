import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'
import { edit, GRAIN, JUNE, mark, ONE, P, Q, ruleFor, start, THREE, TWO } from './start'

/** Without a server: photos that leave a project, and projects that are deleted. */

let phone: FakePhone
let server: FakeServer
let page: Awaited<ReturnType<typeof start>>
beforeEach(async () => {
  localStorage.clear()
  phone = new FakePhone()
  server = new FakeServer()
  phone.scope = ''
  phone.photo({ id: ONE, rule: 'first' })
  phone.photo({ id: TWO, rule: 'first' })
  page = await start(phone, server, 'this-phone')
  await page.lookAtGallery()
})
afterEach(() => {
  phone.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const its = () =>
  phone.rows<{ value: string }>("SELECT value FROM facts WHERE name = 'phone.project'")[0].value
const inside = (project: string) =>
  phone
    .rows<{ photo: string }>('SELECT photo FROM inProjects WHERE project = ? ORDER BY 1', project)
    .map(({ photo }) => photo)
const said = () =>
  phone.rows('SELECT kind, project, photo, dataJson, at FROM changes ORDER BY kind, photo, project')
const set = (project: string, what: 'remove' | 'restore' | 'link', ids: string[]) =>
  page.ask(`/v1/projects/${project}/assets:${what}`, 'POST', { asset_ids: ids })
const drop = (project: string, confirm_title: string) =>
  page.ask(`/v1/projects/${project}`, 'DELETE', { confirm_title, delete_assets: false })
const login = () => {
  phone.scope = 'server account'
  phone.rulesOf = null
  return start(phone, server)
}

it('takes a photo out of the project of the app, and no look puts it back', async () => {
  const id = its()
  expect((await set(id, 'remove', [ONE, idOf('9999')])).body).toEqual({ changed: 1 })
  await page.lookAtGallery()
  // The user removes it from Arciva and brings it back, which is a new photo for the rules.
  await page.setRemoved([ONE], true)
  await page.lookAtGallery()
  await page.setRemoved([ONE], false)
  await page.lookAtGallery()
  // Another app shares the same photo, without a project.
  await page.putIntoPhoneProject([ONE])
  expect(inside(id)).toEqual([TWO])
  expect((await page.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(2)
  // A new one still comes.
  phone.photo({ id: THREE, rule: 'first' })
  await page.lookAtGallery()
  expect(inside(id)).toEqual([TWO, THREE].sort())
})

it('neither puts back what another app has made of its file', async () => {
  await set(its(), 'remove', [ONE])
  phone.photo({ id: THREE, rule: 'first' })
  phone.db.exec(`UPDATE photos SET state = 'old', replacedBy = '${THREE}' WHERE id = '${ONE}'`)
  await page.lookAtGallery()
  expect(inside(its())).toEqual([TWO])
})

it.each(['restore', 'link'] as const)('brings all of it back with "%s"', async (how) => {
  const id = its()
  await page.ask(...mark(id, [ONE], { rating: 4, picked: true }))
  await page.ask(...edit(id, ONE, GRAIN))
  await page.ask(`/v1/projects/${id}/assets/${ONE}/versions/${idOf('eeee')}`, 'PUT', {
    name: 'Warm',
    adjustments: GRAIN,
  })
  const rows = () => phone.rows('SELECT * FROM inProjects ORDER BY photo')
  const [links, changes] = [rows(), said()]
  expect(changes.length).toBeGreaterThan(2)
  await set(id, 'remove', [ONE])
  expect(said()).toEqual([])
  await page.lookAtGallery()
  await set(id, how, [ONE])
  expect(rows()).toEqual(links)
  expect(said()).toEqual(expect.arrayContaining(changes))
  expect(phone.rows("SELECT * FROM facts WHERE name LIKE 'left/%'")).toEqual([])
  expect((await set(id, 'restore', [ONE])).body).toEqual({ changed: 0 })
})

it('keeps to other projects of the photo', async () => {
  await page.ask('/v1/projects', 'POST', { id: Q, title: 'Trip' })
  await set(Q, 'link', [ONE])
  await page.ask(...mark(Q, [ONE], { rating: 3 }))
  await set(its(), 'remove', [ONE])
  expect(inside(Q)).toEqual([ONE])
  expect(phone.rows('SELECT rating FROM inProjects WHERE photo = ?', ONE)).toEqual([{ rating: 3 }])
})

it.each([
  ['into an empty library', false],
  ['into one with the same photo', true],
])('is still true for an account that takes the library over %s', async (_, hasPhoto) => {
  phone.db.exec(`UPDATE photos SET sha256 = 'one' WHERE id = '${ONE}'`)
  await page.ask('/v1/projects', 'POST', { id: Q, title: 'Trip' })
  phone.rules = [ruleFor(Q, { id: 'first', title: 'Trip' })]
  await page.lookAtGallery()
  expect(inside(Q).length).toBe(2)
  await set(Q, 'remove', [ONE])

  if (hasPhoto) phone.photo({ id: THREE, scope: 'server account', sha256: 'one', rule: 'first' })
  const mine = await login()
  await mine.takeOverLibrary('')
  const project = phone.rulesTaken[0][Q] as string
  phone.rules = [ruleFor(project, { id: 'first', title: 'Trip' })]
  phone.rulesOf = 'account'
  await mine.lookAtGallery()
  expect(inside(project)).toHaveLength(1)
  expect(inside(project)).not.toContain(hasPhoto ? THREE : ONE)
  // For the backup, which reads the same.
  expect(
    phone.rows("SELECT name FROM facts WHERE scope = 'server account' AND name LIKE 'left/%'")
  ).toEqual([{ name: `left/${project}/${hasPhoto ? THREE : ONE}` }])
})

it('deletes the project of the app, and no look makes it again', async () => {
  const id = its()
  await page.ask(...mark(id, [ONE], { rating: 4 }))
  expect((await drop(id, 'Something else')).status).toBe(400)
  expect(inside(id)).toHaveLength(2)
  expect((await drop(id, ' Phone photos ')).status).toBe(204)
  expect((await drop(id, 'Phone photos')).status).toBe(404)
  phone.photo({ id: THREE, rule: 'first' })
  phone.photo({ id: idOf('4444'), rule: null })
  await page.lookAtGallery()
  await page.putIntoPhoneProject([idOf('4444')])
  expect((await page.ask('/v1/projects')).body).toEqual([])
  expect(phone.rows('SELECT * FROM inProjects')).toEqual([])
  // The photos are still there.
  expect((await page.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(4)

  // And there is nothing to ask a login about, or to send.
  const mine = await login()
  expect(await mine.otherLibraries()).toEqual([])
})

it('deletes the project of a rule, which an account does not get either', async () => {
  phone.rules = [ruleFor(P, { id: 'first', title: 'Trip' })]
  await page.lookAtGallery()
  await page.ask('/v1/projects', 'POST', { id: Q, title: 'Other' })
  await drop(P, 'Trip')
  await page.lookAtGallery()
  const titles = () => phone.rows('SELECT title FROM projects ORDER BY title')
  const others = titles()
  expect(others).not.toContainEqual({ title: 'Trip' })

  const mine = await login()
  await mine.takeOverLibrary('')
  await mine.lookAtGallery()
  await mine.sendLibrary()
  expect(phone.rulesTaken[0]).not.toHaveProperty(P)
  expect([...server.projects.values()].map(({ title }) => title)).toEqual(['Other'])
  expect(
    phone.rows("SELECT * FROM facts WHERE name LIKE 'deleted/%' AND scope = ?", phone.scope)
  ).toEqual([])
})

it.each(['first', 'second'])(
  'offers a library in which photos were only removed, as the %s one of the account',
  async (which) => {
    await page.setRemoved([ONE], true)
    if (which === 'second') phone.photo({ id: THREE, rule: null, scope: 'server account' })
    const mine = await login()
    expect(await mine.otherLibraries()).toMatchObject([{ scope: '' }])
    await mine.takeOverLibrary('')
    await mine.lookAtGallery()
    const states = phone.rows(
      `SELECT name, state FROM photos WHERE scope = 'server account' AND id <> '${THREE}' ORDER BY name`
    )
    expect(states).toEqual([
      { name: '1111.jpg', state: 'removed' },
      { name: '2222.jpg', state: 'here' },
    ])
    expect(await mine.otherLibraries()).toEqual([])
  }
)

it('shows a photo again that the server has, if it was removed after a logout', async () => {
  phone.db.exec('DELETE FROM photos; DELETE FROM projects; DELETE FROM facts')
  phone.photo({ id: ONE, onServer: true, scope: 'server account' })
  phone.photo({ id: TWO, scope: 'server account' })
  const before = await login()
  await before.partLibrary('phone')
  phone.scope = ''
  const alone = await start(phone, server, 'this-phone')
  await alone.setRemoved([ONE, TWO], true)
  await login()
  expect(phone.rows('SELECT id, scope, state, onServer FROM photos ORDER BY id')).toEqual([
    { id: ONE, scope: 'server account', state: 'here', onServer: 1 },
    // Only the phone has this one, so it stays removed, and is not sent.
    { id: TWO, scope: 'server account', state: 'removed', onServer: 0 },
  ])
})

it('leaves on the server what it has already', async () => {
  // The phone has gone on with the library of an account, and comes back to it.
  phone.db.exec(
    'DELETE FROM photos; DELETE FROM projects; DELETE FROM inProjects; DELETE FROM facts'
  )
  phone.scope = 'server account'
  server.project(P, 'Trip')
  server.photo(ONE, JUNE)
  phone.photo({ id: ONE, rule: 'first', onServer: true })
  phone.rules = [ruleFor(P, { id: 'first', title: 'Trip' })]
  const before = await start(phone, server)
  await before.partLibrary('phone')
  phone.scope = ''
  phone.rules = []
  page = await start(phone, server, 'this-phone')
  expect((await drop(P, 'Trip')).status).toBe(204)
  await page.lookAtGallery()
  expect((await page.ask('/v1/projects')).body).not.toContainEqual(
    expect.objectContaining({ id: P })
  )
  const mine = await login()
  await mine.lookAtGallery()
  await mine.sendLibrary()
  expect(server.asked('DELETE', /projects/)).toEqual([])
  expect((await mine.ask('/v1/projects')).body).toMatchObject([{ id: P, title: 'Trip' }])
})

it('sends a project only once if the user and a card have put photos into it', async () => {
  const id = its()
  phone.photo({ id: THREE, rule: 'copies/x' })
  await page.ask('/v1/projects', 'POST', { id: Q, title: 'Other' })
  await set(id, 'link', [THREE])
  phone.photo({ id: idOf('4444'), rule: 'copies/x' })
  phone.copies = [{ id: 'copies/x', project: id, title: 'Phone photos' }]
  await page.lookAtGallery()
  const projects = () =>
    phone.rows("SELECT dataJson FROM changes WHERE kind = 'project' AND project = ?", id)
  expect(projects()).toEqual([{ dataJson: null }])
  phone.copies = []
  const mine = await login()
  await mine.takeOverLibrary('')
  await mine.sendLibrary()
  const sent = server
    .asked('POST', /\/v1\/projects$/)
    .map(({ body }) => (body as { id: string }).id)
  expect(sent.filter((one) => one === id)).toHaveLength(1)
})
