import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { unpackPhotos } from '../../../features/hub/lightPhotos'
import { textOf } from '../../base64'
import { IdChanges, Library } from '../library'
import { compactPhotos } from '../lists'
import { wallTime } from '../photos'
import type { Row, Value } from '../rows'
import { FakePhone, idOf } from './fakePhone'

let phone: FakePhone
const id = (n: number) => idOf(n.toString(16).padStart(8, '0'))

beforeEach(() => {
  phone = new FakePhone('')
})
afterEach(() => phone.remove())

function seed(count: number, taken: string) {
  if (!count) return
  phone.db.exec(`WITH RECURSIVE numbers(n) AS (
    SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < ${count}
  ) INSERT INTO photos (id, scope, state, name, type, taken)
    SELECT printf('%08x-0000-4000-a000-000000000000', n), '', 'here', 'a.jpg',
      'image/jpeg', ${taken} FROM numbers`)
}

class LocalList extends Library {
  readonly pages: string[] = []
  afterPage?: () => void

  override async rows<T = Row>(sql: string, ...values: Value[]) {
    const rows = await super.rows<T>(sql, ...values)
    if (sql.includes('ORDER BY photos.taken')) {
      this.pages.push(sql)
      this.afterPage?.()
    }
    return rows
  }
}

async function list(lib: Library, cursor = 0, signal?: AbortSignal) {
  const ask = vi.fn(() => Promise.reject(new Error('unexpected network request')))
  const query = new URLSearchParams({ mode: 'all', cursor: String(cursor) })
  const answer = await compactPhotos(lib, query, ask, ask, signal)
  return answer.json()
}

it.each([0, 4999, 5000, 5001])('keeps all %i photos with equal dates in ID order', async (n) => {
  seed(n, '1000')
  const lib = new LocalList('')
  const result = await list(lib)
  expect(result.total).toBe(n)
  expect((await unpackPhotos(result)).map((photo) => photo.asset_id)).toEqual(
    Array.from({ length: n }, (_, index) => id(index + 1))
  )
  expect(lib.pages.some((sql) => /OFFSET [1-9]/.test(sql))).toBe(false)
})

it('continues past equal, negative and missing dates within the same account', async () => {
  seed(10100, 'CASE WHEN n <= 5010 THEN 0 WHEN n <= 5014 THEN -1000 END')
  phone.photo({ id: id(11000), scope: 'another account', taken: 0 })
  phone.photo({ id: id(11001), state: 'removed', taken: -1001 })
  phone.photo({ id: id(11002), onServer: true, taken: 0 })
  const lib = new LocalList('')
  const result = await list(lib, 7)
  const photos = await unpackPhotos(result)
  expect(result.total).toBe(10100)
  expect(photos.map((photo) => photo.asset_id)).toEqual(
    Array.from({ length: 10093 }, (_, index) => id(index + 8))
  )
  expect(photos[5011 - 8].taken_at).toBe(wallTime(-1000))
  expect(photos[5015 - 8].taken_at).toBe(wallTime(0))
  expect(lib.pages.slice(1).every((sql) => !sql.includes('OFFSET'))).toBe(true)
})

it('starts over when an upload renames a photo between blocks', async () => {
  seed(5001, '1000')
  const lib = new LocalList('')
  lib.afterPage = () => {
    lib.afterPage = undefined
    phone.uploaded(id(1), id(6000), 'here', false)
    lib.rename(id(1), id(6000))
  }
  const photos = await unpackPhotos(await list(lib))
  expect(photos).toHaveLength(5001)
  expect(photos[0].asset_id).toBe(id(2))
  expect(photos.at(-1)?.asset_id).toBe(id(6000))
  expect(lib.seen.has(id(1))).toBe(false)
})

it.each(['cancel', 'close'])('stops between blocks on %s', async (reason) => {
  seed(5001, 'n')
  const lib = new LocalList('')
  const controller = new AbortController()
  lib.afterPage = () => {
    if (reason === 'cancel') controller.abort()
    else lib.closed = true
  }
  await expect(list(lib, 0, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  expect(lib.pages).toHaveLength(1)
  expect(lib.seen.size).toBe(0)
})

it('stops after one restart when the list keeps changing', async () => {
  seed(5, 'n')
  const lib = new LocalList('')
  lib.afterPage = () => lib.note([id(1)], false)
  await expect(list(lib)).rejects.toBeInstanceOf(IdChanges)
  expect(lib.pages).toHaveLength(2)
  expect(lib.seen.size).toBe(0)
})

it('moves pairs and project membership with the photos when merging server and phone', async () => {
  const scope = 'server account'
  const project = id(90)
  for (const [number, taken] of [
    [1, 3000],
    [3, 2000],
    [4, 1000],
    [6, -1000],
  ])
    phone.photo({ id: id(number), taken, scope })
  phone.db.prepare('INSERT INTO inProjects(project, photo) VALUES (?, ?)').run(project, id(3))
  const ids = (...values: number[]) =>
    textOf(
      Uint8Array.from(
        values.flatMap((n) =>
          id(n)
            .replaceAll('-', '')
            .match(/../g)!
            .map((hex) => parseInt(hex, 16))
        )
      )
    )
  const server = {
    total: 2,
    count: 2,
    ids: ids(2, 5),
    times: textOf(new Float64Array([2000, 0])),
    kinds: textOf(new Uint8Array([4, 5])),
    paired: textOf(new Uint32Array([0, 1])),
    pairs: ids(7, 7),
    members: textOf(new Uint32Array([1])),
  }
  const lib = new Library(scope)
  const query = new URLSearchParams({ mode: 'all', member_of: project })
  const ask = async () => new Response(JSON.stringify(server))
  const answer = await compactPhotos(lib, query, ask, ask)
  const result = await answer.json()
  expect(result.total).toBe(6)
  const photos = await unpackPhotos(result, project)
  expect(photos.map((item) => item.asset_id)).toEqual([1, 2, 3, 4, 5, 6].map(id))
  expect(photos.map((item) => item.on_phone)).toEqual([true, false, true, true, false, true])
  expect(photos.map((item) => item.pair_id)).toEqual([null, id(7), null, null, id(7), null])
  expect(
    photos.filter((item) => item.projects?.[0]?.project_id === project).map((item) => item.asset_id)
  ).toEqual([id(3), id(5)])
  expect(photos[4].type).toBe('RAW')
})

it('keeps the added order within a project when continuing past a full block', async () => {
  seed(5002, 'n')
  const project = id(9000)
  phone.db
    .prepare('INSERT INTO inProjects(project, photo, addedAt) SELECT ?, id, -taken FROM photos')
    .run(project)
  const query = new URLSearchParams({ mode: 'project', project_id: project, cursor: '1' })
  const ask = async () => {
    throw new Error('unexpected network request')
  }
  const result = await compactPhotos(new Library(''), query, ask, ask)
  const photos = await unpackPhotos(await result.json())
  expect(photos.map((it) => it.asset_id)).toEqual(Array.from({ length: 5001 }, (_, i) => id(i + 2)))
})
