import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'
import { DAY, edit, GRAIN, JUNE, mark, P, Q, start } from './start'

/** Somebody has worked on a phone alone for a while, and then connects a server. */

const CAMERA = ['1111', '2222', '3333', '4444', '5555', '6666', '7777'].map(idOf)
let phone: FakePhone
let server: FakeServer

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'], now: JUNE })
  phone = new FakePhone('')
  server = new FakeServer()
})
afterEach(() => {
  phone.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

type Page = Awaited<ReturnType<typeof start>>
const today = (page: number) => vi.setSystemTime(JUNE + page * DAY)
const phoneProject = () =>
  phone.rows<{ value: string }>("SELECT value FROM facts WHERE name = 'phone.project'")[0].value

/** Each day the app starts anew, with one more photo. All get stars, and every second one edits. */
async function week() {
  for (const [day, id] of CAMERA.entries()) {
    today(day)
    phone.photo({ id, rule: 'first', taken: JUNE + day * DAY })
    const page = await start(phone, server, 'this-phone')
    await page.ask(...mark(phoneProject(), [id], { rating: 1 + (day % 5) }))
    if (day === 1) await page.ask('/v1/projects', 'POST', { id: P, title: 'Trip' })
    if (day > 0 && day % 2) {
      await page.ask(`/v1/projects/${P}/assets:link`, 'POST', { asset_ids: [id] })
      await page.ask(...edit(P, id, { grain: { amount: day / 10 } }))
    }
    if (day === 5) await page.ask(`/v1/projects/${P}`, 'PATCH', { title: 'Coast' })
  }
  // Without a server, nobody was asked anything.
  expect(server.calls).toEqual([])
  return phoneProject()
}

async function login() {
  phone.scope = 'server account'
  phone.rulesOf = null
  today(CAMERA.length)
  const page = await start(phone, server)
  await page.sendLibrary()
  return page
}

/** The backup sends all files. The server may have some of them already, with IDs of its own. */
async function backUp(page: Page) {
  const rows = phone.rows<{ id: string; sha256: string; taken: number }>(
    "SELECT id, sha256, taken FROM photos WHERE scope = 'server account' AND onServer = 0"
  )
  for (const { id, sha256, taken } of rows) {
    const known = [...server.photos].find(([, { sha }]) => sha === sha256)?.[0]
    if (!known) server.photo(id, taken, { sha: sha256 })
    phone.uploaded(id, known ?? id)
  }
  await page.sendLibrary()
}
const waiting = () => phone.rows("SELECT * FROM changes WHERE scope = 'server account'")
const titles = () => [...server.projects.values()].map(({ title }) => title).sort()
const sent = () => server.calls.filter(({ method }) => method !== 'GET')

it('sends a week of work once, and only after the answer', async () => {
  const first = await week()
  const page = await login()
  expect(sent()).toEqual([])
  expect(server.projects.size).toBe(0)

  await page.takeOverLibrary('')
  await backUp(page)
  expect(titles()).toEqual(['Coast', 'Phone photos'])
  for (const [day, id] of CAMERA.entries()) {
    expect(server.marks(first, id)).toMatchObject({ rating: 1 + (day % 5) })
    if (day % 2)
      expect(server.marks(P, id)?.edits).toEqual({ quick_fix: { grain: { amount: day / 10 } } })
    else expect(server.marks(P, id)).toBeUndefined()
  }
  expect(waiting()).toEqual([])
  // The phone shows the same as before.
  const { assets, total } = (await page.ask('/v1/image-hub/assets?mode=all')).body
  expect(total).toBe(CAMERA.length)
  expect(assets).toHaveLength(CAMERA.length)

  const calls = sent().length
  const again = await start(phone, server)
  await again.sendLibrary()
  expect(await again.otherLibraries()).toEqual([])
  expect(sent()).toHaveLength(calls)
})

it('has each photo once if the server knows half of them already', async () => {
  const first = await week()
  server.project(Q, 'From the computer')
  const half = CAMERA.slice(0, 3)
  const onServer = ['a111', 'a222', 'a333'].map(idOf)
  onServer.forEach((id, at) =>
    server.photo(id, JUNE + at * DAY, { project: Q, sha: `sha-${half[at]}`, rating: 2 })
  )
  const page = await login()
  await page.takeOverLibrary('')
  await backUp(page)
  expect(server.photos.size).toBe(CAMERA.length)
  expect(titles()).toEqual(['Coast', 'From the computer', 'Phone photos'])
  onServer.forEach((id, at) => {
    expect(server.marks(first, id)).toMatchObject({ rating: 1 + at })
    // What was said on the computer is about another project.
    expect(server.marks(Q, id)).toMatchObject({ rating: 2, edits: null })
  })
  expect(waiting()).toEqual([])
  expect((await page.ask('/v1/image-hub/assets?mode=all')).body.total).toBe(CAMERA.length)
})

it('brings the work of two phones into one account', async () => {
  await week()
  const one = await login()
  await one.takeOverLibrary('')
  await backUp(one)
  const before = structuredClone([...server.projects])
  phone.remove()

  // The other one has one of the photos as well, and a project with the same name.
  const [SAME, OWN] = ['b111', 'b222'].map(idOf)
  phone = new FakePhone('')
  phone.photo({ id: SAME, rule: 'first', sha256: `sha-${CAMERA[1]}` })
  phone.photo({ id: OWN, rule: 'first' })
  const alone = await start(phone, server, 'this-phone')
  await alone.ask('/v1/projects', 'POST', { id: Q, title: 'Coast' })
  await alone.ask(`/v1/projects/${Q}/assets:link`, 'POST', { asset_ids: [SAME, OWN] })
  await alone.ask(...mark(Q, [SAME, OWN], { rating: 5 }))
  await alone.ask(...edit(Q, SAME, GRAIN))
  const two = await login()
  await two.takeOverLibrary('')
  await backUp(two)

  expect(server.photos.size).toBe(CAMERA.length + 1)
  expect(titles()).toEqual(['Coast', 'Coast', 'Phone photos'])
  expect(server.marks(Q, CAMERA[1])).toMatchObject({ rating: 5, edits: { quick_fix: GRAIN } })
  expect(server.marks(Q, OWN)).toMatchObject({ rating: 5 })
  expect(waiting()).toEqual([])
  // The first phone's projects are as they were.
  expect([...server.projects].slice(0, before.length)).toEqual(before)
})
