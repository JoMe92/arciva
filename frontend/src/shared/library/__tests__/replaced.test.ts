import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakePhone, idOf } from './fakePhone'
import { FakeServer } from './fakeServer'

const P = idOf('aaaa')
const Q = idOf('bbbb')
const [ONE, TWO, THREE] = ['1111', '2222', '3333'].map(idOf)

let phone: FakePhone
let server: FakeServer

async function start() {
  phone.forgetPage()
  vi.resetModules()
  const library = await import('../index')
  library.startLibrary()
  await library.openLibrary('account')
  await library.lookAtGallery()
  return library
}

const link = (project: string, photo: string, more: Record<string, string | number> = {}) => {
  const row = { project, photo, addedAt: 1, updatedAt: 1, ...more }
  const names = Object.keys(row)
  phone.db
    .prepare(`INSERT INTO inProjects (${names}) VALUES (${names.map(() => '?')})`)
    .run(...Object.values(row))
}
let count = 0
const change = (kind: string, project: string, photo: string, dataJson: string | null = null) =>
  phone.db
    .prepare(
      'INSERT INTO changes (id, scope, kind, project, photo, dataJson, at) VALUES (?,?,?,?,?,?,1)'
    )
    .run(`c${++count}`, 'server account', kind, project, photo, dataJson)
const project = (id: string, gone = 0) =>
  phone.db
    .prepare(
      "INSERT INTO projects (id, scope, title, confirmed, gone) VALUES (?, 'server account', 'Trip', 1, ?)"
    )
    .run(id, gone)
const links = (photo: string) =>
  phone.rows('SELECT project, rating, flag, editsJson FROM inProjects WHERE photo = ?', photo)
const kinds = (photo: string) =>
  phone
    .rows<{ kind: string }>('SELECT kind FROM changes WHERE photo = ? ORDER BY kind', photo)
    .map(({ kind }) => kind)
const EDITS = '{"quick_fix":{"grain":{"amount":0.5}}}'

beforeEach(() => {
  localStorage.clear()
  phone = new FakePhone()
  server = new FakeServer()
  server.project(P)
  project(P)
})
afterEach(() => {
  phone.remove()
  vi.unstubAllGlobals()
})

/** ONE was edited in Arciva, and then by another app, which made TWO of it. */
function replaced() {
  phone.photo({ id: TWO, name: 'a.jpg' })
  phone.photo({ id: ONE, name: 'a.jpg', state: 'old', replacedBy: TWO })
  link(P, ONE, { rating: 4, editsJson: EDITS })
  for (const kind of ['link', 'phone-marks', 'phone-edits']) change(kind, P, ONE)
  change('version', P, ONE, '{"name":"Soft","adjustments":{}}')
}

describe('a file that another app has changed', () => {
  it('asks about it, and gives the edits to the new content', async () => {
    replaced()
    const { replacedPhotos, settleReplaced } = await start()
    expect(await replacedPhotos()).toEqual([{ id: ONE, next: TWO, name: 'a.jpg' }])

    await settleReplaced([ONE], true)
    expect(links(TWO)).toEqual([{ project: P, rating: 4, flag: null, editsJson: EDITS }])
    expect(kinds(TWO)).toEqual(['link', 'phone-edits', 'phone-marks', 'version'])
    expect(phone.rows('SELECT id FROM photos')).toEqual([{ id: TWO }])
    expect(links(ONE)).toEqual([])
    expect(kinds(ONE)).toEqual([])
    expect(await replacedPhotos()).toEqual([])
  })

  it('leaves what the new content has already', async () => {
    replaced()
    link(P, TWO, { rating: 2 })
    change('link', P, TWO)
    const { settleReplaced } = await start()
    await settleReplaced([ONE], true)
    expect(links(TWO)).toEqual([{ project: P, rating: 2, flag: null, editsJson: EDITS }])
    // It is on its way into the project already, so that is not said twice.
    expect(kinds(TWO)).toEqual(['link', 'phone-edits', 'phone-marks', 'version'])
  })

  it('drops the edits if the user wants that', async () => {
    replaced()
    const { replacedPhotos, settleReplaced, waitingChanges } = await start()
    await settleReplaced([ONE], false)
    expect(await replacedPhotos()).toEqual([])
    expect(await waitingChanges()).toEqual([])
    expect(links(TWO)).toEqual([])
    expect(phone.rows('SELECT id FROM photos')).toEqual([{ id: TWO }])
  })

  it('follows a file that was changed twice', async () => {
    replaced()
    phone.photo({ id: THREE, name: 'a.jpg' })
    phone.db.prepare("UPDATE photos SET state = 'old', replacedBy = ? WHERE id = ?").run(THREE, TWO)
    link(P, TWO, { rating: 1 })
    const { replacedPhotos, settleReplaced } = await start()
    expect((await replacedPhotos()).map(({ id, next }) => [id, next])).toEqual([
      [ONE, THREE],
      [TWO, THREE],
    ])
    await settleReplaced([TWO], true)
    expect((await replacedPhotos()).map(({ id, next }) => [id, next])).toEqual([[ONE, THREE]])
    await settleReplaced([ONE], true)
    expect(links(THREE)).toEqual([{ project: P, rating: 1, flag: null, editsJson: EDITS }])
  })

  it('does not ask without a reason', async () => {
    phone.photo({ id: TWO })
    // Nothing was done with it.
    phone.photo({ id: ONE, state: 'old', replacedBy: TWO })
    // The server has the old content.
    phone.photo({ id: THREE, state: 'old', replacedBy: TWO, onServer: true })
    link(P, THREE, { rating: 3 })
    // Both are in the project of their rule.
    link(P, ONE)
    link(P, TWO)
    const { replacedPhotos } = await start()
    expect(await replacedPhotos()).toEqual([])
    project(Q)
    link(Q, ONE)
    expect(await replacedPhotos()).toHaveLength(1)
  })

  it('asks nobody about photos of another account', async () => {
    replaced()
    phone.db.exec("UPDATE photos SET scope = 'server other'")
    const { replacedPhotos, settleReplaced } = await start()
    expect(await replacedPhotos()).toEqual([])
    await settleReplaced([ONE], false)
    expect(phone.rows('SELECT id FROM photos')).toHaveLength(2)
  })
})

it('names a photo as the gallery of the phone does', async () => {
  phone.photo({ id: ONE, name: 'film.mp4', type: 'video/mp4' })
  phone.photo({ id: TWO, state: 'gone' })
  const place = (photo: string, id: number) =>
    phone.db
      .prepare("INSERT INTO places (photo, volume, mediaId) VALUES (?, 'external_primary', ?)")
      .run(photo, id)
  place(ONE, 12)
  place(TWO, 13)
  const { galleryIdOf } = await start()
  expect(await galleryIdOf(ONE)).toBe('video/12')
  expect(await galleryIdOf(TWO)).toBeNull()
})
