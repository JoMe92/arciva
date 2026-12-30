import type {
  CompactPhotoList,
  ImageHubAsset,
  ImageHubAssetsPage,
  ImageHubDateBucket,
} from '../api/hub'
import { bytesOf, textOf } from '../base64'
import { captureTime } from '../captureTime'
import { noteGap } from '../serverGaps'
import { choiceOf, clock, type Choice } from './filters'
import { IdChanges, PAGE, type Library } from './library'
import {
  hubItems,
  IN_PROJECT,
  FROM_LINKS,
  photoPage,
  typeOf,
  wallMilliseconds,
  type PhotoRow,
} from './photos'
import { isMissing, isWithoutServer, reply } from './reply'
import type { Row } from './rows'
import { waitingMarks } from './waiting'

/**
 * The lists of the library, with the photos of the server and those that only the phone has.
 *
 * `cursor` is the number of photos before the page, also in a merged list. So the first thing to
 * find out is how many of them are of the phone. It is remembered for the next page. Otherwise a
 * few short questions to the server find it, as for the middle of two sorted lists.
 *
 * Without a connection, the app answers with the same address that was asked before. So the server is
 * asked for the same pages as without the phone: what the first page has no room for waits in
 * `Library.rest`. Photos that were sent since then come from the phone, see `offlinePage`.
 */

/** Asks the server. */
export type Ask = (query: URLSearchParams) => Promise<Response>

type Spot = { time: number; id: string }

const NEWEST = 'photos.taken DESC, photos.id'

const count = async (lib: Library, { where, values }: Choice) =>
  (await lib.one<{ n: number }>(`SELECT count(*) AS n FROM photos WHERE ${where}`, ...values))?.n ??
  0

const isBefore = (a: Spot, b: Spot) => a.time > b.time || (a.time === b.time && a.id < b.id)

const spotOf = ({ asset_id, taken_at, created_at }: ImageHubAsset): Spot => ({
  time: Date.parse(captureTime(taken_at) ?? created_at ?? '') || 0,
  id: asset_id,
})
const rowSpot = ({ id, taken }: Pick<PhotoRow, 'id' | 'taken'>): Spot => ({ time: taken ?? 0, id })

/** Both keep their own order, also where the clocks of server and phone differ. */
export function merged<A, B>(
  server: A[],
  phone: B[],
  phoneFirst: (phone: B, server: A) => boolean,
  limit = Infinity
): { items: (A | B)[]; phones: number } {
  const items: (A | B)[] = []
  let phones = 0
  let others = 0
  while (items.length < limit && (others < server.length || phones < phone.length)) {
    if (
      phones < phone.length &&
      (others >= server.length || phoneFirst(phone[phones], server[others]))
    )
      items.push(phone[phones++])
    else items.push(server[others++])
  }
  return { items, phones }
}

/** A list by date is merged by date. In a project, what is not on the server came last. */
const isByAdding = (query: URLSearchParams) => (query.get('mode') ?? 'project') === 'project'

const orderOf = (query: URLSearchParams) =>
  isByAdding(query)
    ? {
        order: `(SELECT max(i.addedAt) FROM inProjects i WHERE i.photo = photos.id${
          query.get('project_id') ? ' AND i.project = ?' : ''
        }) DESC, photos.id`,
        more: query.get('project_id') ? [query.get('project_id')!] : [],
      }
    : { order: NEWEST, more: [] }

function keyOf(query: URLSearchParams): string {
  const rest = new URLSearchParams(query)
  for (const name of ['cursor', 'limit', 'view', 'member_of']) rest.delete(name)
  rest.sort()
  return rest.toString()
}

function keepPlace(lib: Library, key: string, offset: number, phones: number) {
  const known = lib.places.get(key) ?? new Map<number, number>()
  lib.places.set(key, known.set(offset, phones))
}

/** The same after a page that somebody has seen, whatever happens to the photos later. */
function keepEnd(lib: Library, key: string, offset: number, phones: number) {
  keepPlace(lib, key, offset, phones)
  lib.ends.set(`${offset} ${key}`, phones)
}

/**
 * Whether the server has more or fewer photos than when the places of this list were found. Then
 * they are found again. Without a question for changes, nobody else would say it.
 */
function isOutdated(lib: Library, query: URLSearchParams, total: number): boolean {
  const key = keyOf(query)
  const before = lib.totals.get(key)
  lib.totals.set(key, total)
  if (before === undefined || before === total) return false
  lib.places.delete(key)
  lib.rest.delete(key)
  return true
}

/**
 * Where the server is asked for the page after its first `place` photos, and the photos `before` it
 * that came with the first page and are not shown yet.
 */
function nextOf(lib: Library, query: URLSearchParams, offset: number, place: number) {
  const rest = offset ? lib.rest.get(keyOf(query)) : undefined
  return rest?.place === place ? rest : { cursor: place, before: [], total: null }
}

/** After a first page with `place` photos of the server: the others wait for the next page. */
function keepRest(lib: Library, query: URLSearchParams, page: ImageHubAssetsPage, place: number) {
  const { assets, total } = page
  const before = assets.slice(place)
  lib.rest.set(keyOf(query), { place, cursor: assets.length, before, total })
}

/** How many of the first `offset` photos of the merged list are of the phone. */
async function phonesBefore(
  lib: Library,
  query: URLSearchParams,
  choice: Choice,
  total: number,
  offset: number,
  ask: Ask
): Promise<number> {
  if (!offset) return 0
  if (isByAdding(query)) return Math.min(offset, total)
  const key = keyOf(query)
  const known = lib.places.get(key)?.get(offset)
  if (known !== undefined) return known
  let low = 0
  let high = Math.min(offset, total)
  while (low < high) {
    const middle = (low + high) >> 1
    const one = new URLSearchParams(query)
    one.set('cursor', String(offset - middle - 1))
    one.set('limit', '1')
    one.delete('member_of')
    const [answer, [phone]] = await Promise.all([
      ask(one),
      photoPage(lib, { ...choice, order: NEWEST }, 1, middle),
    ])
    // Then `keptPage` finds it.
    if (isWithoutServer(answer)) return Math.min(offset, total)
    const [server] = answer.ok ? ((await answer.json()) as ImageHubAssetsPage).assets : []
    // Then these many photos of the phone are enough.
    if (server && phone && isBefore(spotOf(server), rowSpot(phone))) high = middle
    else low = middle + 1
  }
  keepPlace(lib, key, offset, low)
  return low
}

/** As the server names them in its answers. The interface translates them itself. */
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

async function bucketsOf(
  lib: Library,
  { where, values }: Choice,
  year: number,
  month: number
): Promise<ImageHubDateBucket[]> {
  const part = clock(month ? '%d' : year ? '%m' : '%Y')
  const rows = await lib.rows<{ value: number; n: number }>(
    `SELECT ${part} AS value, count(*) AS n FROM photos WHERE ${where} GROUP BY 1 ORDER BY 1 DESC`,
    ...values
  )
  const two = (value: number) => String(value).padStart(2, '0')
  return rows.map(({ value, n }) => {
    if (!year) return { key: `${value}`, year: value, label: `${value}`, asset_count: n }
    if (!month)
      return {
        key: `${year}-${two(value)}`,
        year,
        month: value,
        label: `${MONTHS[value - 1]} ${year}`,
        asset_count: n,
      }
    return {
      key: `${year}-${two(month)}-${two(value)}`,
      year,
      month,
      day: value,
      label: `${MONTHS[month - 1].slice(0, 3)} ${two(value)}, ${year}`,
      asset_count: n,
    }
  })
}

function withBuckets(server: ImageHubDateBucket[], phone: ImageHubDateBucket[]) {
  const all = new Map(server.map((bucket) => [bucket.key, bucket]))
  for (const bucket of phone) {
    const known = all.get(bucket.key)
    all.set(
      bucket.key,
      known ? { ...known, asset_count: known.asset_count + bucket.asset_count } : bucket
    )
  }
  return [...all.values()].sort((a, b) => (a.key < b.key ? 1 : -1))
}

export const NO_PAGE: ImageHubAssetsPage = { assets: [], total: 0, next_cursor: null, buckets: [] }

/** The photos of the server with the stars and labels that still wait here. */
async function withWaiting(lib: Library, assets: ImageHubAsset[], project: string | null) {
  const waiting = await waitingMarks(lib)
  if (!waiting.size) return assets
  return assets.map((asset) => {
    const projects = asset.projects?.map((ref) => {
      const marks = waiting.get(`${ref.project_id}/${asset.asset_id}`)
      return marks ? { ...ref, metadata_state: { ...ref.metadata_state, ...marks } } : ref
    })
    const first = waiting.get(`${project ?? projects?.[0]?.project_id}/${asset.asset_id}`)
    if (!first) return projects ? { ...asset, projects } : asset
    const { rating = asset.rating, color_label: label = asset.label } = first
    return { ...asset, projects, rating, label }
  })
}

/** The next page of the server. The first one has no cursor, also in what the app has kept. */
function fromPlace(query: URLSearchParams, place: number): URLSearchParams {
  const rest = new URLSearchParams(query)
  if (place > 0) rest.set('cursor', String(place))
  else rest.delete('cursor')
  return rest
}

/**
 * What the app has kept for the page after `offset`. If the page began somewhere else at that time,
 * the whole list has everything as well, and the interface shows each photo only once. `phones` is
 * the last known number of photos of the phone before it.
 */
async function keptPage(
  lib: Library,
  query: URLSearchParams,
  offset: number,
  phones: number,
  ask: Ask
): Promise<{ answer: Response; place: number; before: ImageHubAsset[] }> {
  const place = Math.max(0, offset - (lib.ends.get(`${offset} ${keyOf(query)}`) ?? phones))
  const { cursor, before, total } = nextOf(lib, query, offset, place)
  const answer = await ask(fromPlace(query, cursor))
  // The first page had everything of a short list, so nothing is missing after it.
  if (isMissing(answer) && total === cursor)
    return { answer: reply({ ...NO_PAGE, ...NO_PHOTOS, total }, 200, answer), place, before }
  if (!cursor || !isMissing(answer)) return { answer, place, before }
  const whole = await ask(fromPlace(query, 0))
  // With more to follow, it is only a first page, and comes again and again.
  const isWhole = whole.ok && !((await whole.clone().json()) as ImageHubAssetsPage).next_cursor
  return isWhole ? { answer: whole, place: 0, before: [] } : { answer, place, before }
}

/** A list that begins without the server consists of what the phone has, page by page. */
function noteStart(lib: Library, query: URLSearchParams, offset: number, answer: Response) {
  // Single photos are no list.
  if (offset || query.get('filters')?.includes('"ids"')) return
  const isGap = isMissing(answer)
  if (isGap) lib.without.add(keyOf(query))
  else lib.without.delete(keyOf(query))
  // The calendar only asks for its numbers.
  if (query.get('limit') !== '0') noteGap('library', isGap)
}

/**
 * A page without a connection: what the app has kept, and all photos whose files are here. Null if
 * there is neither. Then the answer of the app says more than an empty list.
 */
async function offlinePage(
  lib: Library,
  query: URLSearchParams,
  ask: Ask,
  offset: number,
  phonesBefore = 0
): Promise<Response | null> {
  const choice = choiceOf(lib.scope, query, true)
  if (!choice) return null
  const unsent = { ...choice, where: `${choice.where} AND photos.onServer = 0` }
  const { ids } = choice
  const limit = Number(query.get('limit') ?? 100)
  const project = query.get('project_id')
  const { order, more } = orderOf(query)
  // Without the first page of the server, the photos of the phone are counted as on their own.
  const alone = !ids && lib.without.has(keyOf(query))
  const kept =
    alone && offset
      ? undefined
      : await keptPage(lib, query, ids ? 0 : offset, ids ? 0 : phonesBefore, ask)
  const answer = kept?.answer
  const missing = !answer || isMissing(answer)
  // The connection is back, and the server refuses.
  if (!missing && !answer.ok) return answer
  const page = missing ? { ...NO_PAGE } : ((await answer.json()) as ImageHubAssetsPage)
  if (kept?.before.length) page.assets = [...kept.before, ...page.assets]
  const goesOn = Boolean(page.next_cursor)
  const last = page.assets.at(-1)
  const listed = new Set(page.assets.map(({ asset_id }) => asset_id))

  const wanted: Choice = { ...choice, values: [...choice.values] }
  if (goesOn && !ids) {
    // What was sent since then may also be on a later page, which only its date can tell.
    if (isByAdding(query) || (query.get('sort') ?? 'newest') !== 'newest')
      wanted.where += ' AND photos.onServer = 0'
    else if (last) {
      wanted.where += ' AND photos.taken >= ?'
      wanted.values.push(spotOf(last).time)
    }
  }
  const total = await count(lib, wanted)
  if (missing && !total) return null
  // All of thousands of new photos would take too long for the first page.
  const isFirst = !missing && !ids && !offset && limit > 0
  const found = await photoPage(
    lib,
    { ...wanted, order, values: [...wanted.values, ...more] },
    alone ? limit : isFirst ? limit + listed.size : limit && PAGE,
    alone ? offset : 0
  )
  const rows = found.filter(({ id }) => !listed.has(id))
  let shown: (ImageHubAsset | PhotoRow)[]
  let place = kept ? kept.place + page.assets.length : 0
  if (ids) {
    const places = new Map(ids.map((id, index) => [id, index]))
    const placeOf = (item: ImageHubAsset | PhotoRow) =>
      places.get('asset_id' in item ? item.asset_id : item.id)!
    shown = [...page.assets, ...rows].sort((a, b) => placeOf(a) - placeOf(b))
  } else {
    const both = merged(
      page.assets,
      rows,
      (phone, other) => isByAdding(query) || isBefore(rowSpot(phone), spotOf(other)),
      isFirst ? limit : Infinity
    )
    shown = both.items
    if (isFirst) {
      place = shown.length - both.phones
      keepRest(lib, query, page, place)
    }
  }
  const phones = await hubItems(
    lib,
    shown.filter((item): item is PhotoRow => !('asset_id' in item)),
    project
  )
  const byId = new Map(phones.map((item) => [item.asset_id, item]))
  const assets = await withWaiting(
    lib,
    shown.map((item) => ('asset_id' in item ? item : byId.get(item.id)!)),
    project
  )
  const end = offset + assets.length
  let sent = rows.filter(({ onServer }) => onServer).length
  let hasMore = goesOn
  if (isFirst) {
    const both = await lib.rowsOf<Pick<PhotoRow, 'onServer'>>(
      [...listed],
      `SELECT photos.onServer FROM photos WHERE ${wanted.where} AND photos.id IN (IN)`,
      ...wanted.values
    )
    const allSent = await count(lib, {
      ...wanted,
      where: `${wanted.where} AND photos.onServer = 1`,
    })
    sent = allSent - both.filter(({ onServer }) => onServer).length
    hasMore ||= assets.length < page.assets.length + total - both.length
  }
  if (hasMore && !ids) keepEnd(lib, keyOf(query), end, end - place)
  const [year, month] = ['year', 'month'].map((name) => Number(query.get(name)) || 0)
  const buckets =
    query.get('mode') === 'date' && !query.get('day')
      ? await bucketsOf(lib, missing ? choice : unsent, year, month)
      : []
  return reply(
    {
      assets,
      total: missing ? total : page.total + (await count(lib, unsent)) + sent,
      next_cursor: (alone ? assets.length && end < total : hasMore) ? String(end) : null,
      buckets: withBuckets(page.buckets ?? [], buckets),
      ...(missing && { server_missing: true }),
    } satisfies ImageHubAssetsPage,
    200,
    answer ?? undefined
  )
}

/** `GET /v1/image-hub/assets` */
export async function assetsPage(
  lib: Library,
  query: URLSearchParams,
  ask: Ask
): Promise<Response> {
  const choice = choiceOf(lib.scope, query)
  const total = choice ? await count(lib, choice) : 0
  const project = query.get('project_id')
  const offset = Number(query.get('cursor')) || 0
  if (!lib.alone && offset && lib.without.has(keyOf(query)))
    return (await offlinePage(lib, query, ask, offset)) ?? ask(query)
  if (!choice || !total) {
    if (lib.alone) return reply({ ...NO_PAGE, phone_left_out: !choice })
    const answer = await ask(query)
    if (choice && isWithoutServer(answer)) {
      noteStart(lib, query, offset, answer)
      return (await offlinePage(lib, query, ask, offset)) ?? answer
    }
    noteStart(lib, query, offset, answer)
    if (!answer.ok) return answer
    const page = (await answer.json()) as ImageHubAssetsPage
    if (choice && !offset) {
      lib.rest.delete(keyOf(query))
      lib.ends.set(`${page.assets.length} ${keyOf(query)}`, 0)
    }
    const assets = await withWaiting(lib, page.assets, project)
    return reply({ ...page, assets, ...(!choice && { phone_left_out: true }) }, 200, answer)
  }

  const limit = Number(query.get('limit') ?? 100)
  const year = Number(query.get('year')) || 0
  const month = Number(query.get('month')) || 0
  const { order, more } = orderOf(query)
  const phonePage = (size: number, start: number) =>
    photoPage(lib, { ...choice, order, values: [...choice.values, ...more] }, size, start)
  const buckets =
    query.get('mode') === 'date' && !query.get('day')
      ? await bucketsOf(lib, choice, year, month)
      : []

  // The best results of a search come first, so nothing but the whole list has an order.
  const { ids } = choice
  const findStart = () => phonesBefore(lib, query, choice, total, offset, ask)
  let start = ids || lib.alone ? 0 : await findStart()
  let answer: Response | undefined
  let server = NO_PAGE
  for (let again = false; !lib.alone; again = true) {
    const { cursor, before } = nextOf(lib, query, ids ? 0 : offset, offset - start)
    const next = fromPlace(query, ids ? 0 : cursor)
    if (ids) next.set('limit', String(ids.length))
    answer = await ask(next)
    noteStart(lib, query, offset, answer)
    if (isWithoutServer(answer))
      return (await offlinePage(lib, query, ask, offset, start)) ?? answer
    if (!answer.ok) return answer
    server = (await answer.json()) as ImageHubAssetsPage
    if (ids || !isOutdated(lib, query, server.total) || again) {
      if (before.length) server.assets = [...before, ...server.assets]
      break
    }
    start = await findStart()
    // Behind photos that waited, this answer begins too late, and those are outdated as well.
    if (offset - start === cursor) break
  }
  const listed = new Set(server.assets.map(({ asset_id }) => asset_id))
  const rows = ids
    ? await phonePage(ids.length, 0)
    : await phonePage(limit, lib.alone ? offset : start)
  let shown: (ImageHubAsset | PhotoRow)[]
  if (ids) {
    const place = new Map(ids.map((id, index) => [id, index]))
    const idOf = (item: ImageHubAsset | PhotoRow) => ('asset_id' in item ? item.asset_id : item.id)
    // The upload may have ended a moment ago, and then the server has it too.
    shown = [...server.assets, ...rows.filter(({ id }) => !listed.has(id))]
      .sort((a, b) => place.get(idOf(a))! - place.get(idOf(b))!)
      .slice(offset, offset + limit)
  } else {
    const byAdding = isByAdding(query)
    const both = merged(
      server.assets,
      rows,
      (phone, other) => byAdding || isBefore(rowSpot(phone), spotOf(other)),
      limit
    )
    if (!lib.alone && !offset) keepRest(lib, query, server, both.items.length - both.phones)
    shown = both.items.filter((item) => 'asset_id' in item || !listed.has(item.id))
    if (!byAdding && !lib.alone)
      keepEnd(lib, keyOf(query), offset + both.items.length, start + both.phones)
  }
  const phones = new Map(
    (
      await hubItems(
        lib,
        shown.filter((item): item is PhotoRow => !('asset_id' in item)),
        project
      )
    ).map((item) => [item.asset_id, item])
  )
  const assets = await withWaiting(
    lib,
    shown.map((item) => ('asset_id' in item ? item : phones.get(item.id)!)),
    project
  )
  const all = server.total + total
  const end = offset + assets.length
  return reply(
    {
      assets,
      total: all,
      next_cursor: assets.length && end < all ? String(end) : null,
      buckets: withBuckets(server.buckets ?? [], buckets),
    },
    200,
    answer
  )
}

const KINDS = { JPEG: 0, RAW: 1, VIDEO: 2 }
const IMPORT_DATE = 4
/** Only the phone has it. The list of a server never says this. */
const ON_PHONE = 8
/** The server has it as well, but the picture comes from the file on the phone. */
const FROM_FILE = 16
export const NO_PHOTOS: CompactPhotoList = {
  total: 0,
  count: 0,
  ids: '',
  times: '',
  kinds: '',
  paired: '',
  pairs: '',
  members: '',
}

/** The short list with these photos before it. */
function withBefore(
  list: CompactPhotoList,
  before: ImageHubAsset[],
  project: string | null
): CompactPhotoList {
  if (!before.length) return list
  const joined = (first: Uint8Array, text: string) => {
    const rest = bytesOf(text)
    const all = new Uint8Array(first.length + rest.length)
    all.set(first)
    all.set(rest, first.length)
    return textOf(all)
  }
  const packed = (photos: string[]) => {
    const ids = new Uint8Array(photos.length * 16)
    photos.forEach((id, place) => putId(ids, place, id))
    return ids
  }
  const places = (test: (photo: ImageHubAsset) => unknown, text: string) =>
    textOf(
      new Uint32Array([
        ...before.flatMap((photo, place) => (test(photo) ? [place] : [])),
        ...new Uint32Array(bytesOf(text).buffer).map((place) => place + before.length),
      ])
    )
  const times = before.map((photo) => {
    const { time } = spotOf(photo)
    return photo.taken_at ? wallMilliseconds(time) : time
  })
  return {
    ...list,
    count: list.count + before.length,
    ids: joined(packed(before.map(({ asset_id }) => asset_id)), list.ids),
    times: joined(new Uint8Array(new Float64Array(times).buffer), list.times),
    kinds: joined(
      Uint8Array.from(before, ({ type, taken_at }) => KINDS[type] | (taken_at ? 0 : IMPORT_DATE)),
      list.kinds
    ),
    paired: places(({ pair_id }) => pair_id, list.paired),
    pairs: joined(packed(before.flatMap(({ pair_id }) => pair_id ?? [])), list.pairs),
    members: places(
      ({ projects }) => project && projects?.some(({ project_id }) => project_id === project),
      list.members
    ),
  }
}

type Short = Pick<PhotoRow, 'id' | 'taken' | 'name' | 'type' | 'onServer'>
const SHORT_PHOTOS =
  'SELECT photos.id, photos.taken, photos.name, photos.type, photos.onServer FROM photos'

/** Continue in the time index from the last block. Equal dates continue by ID.
 * A range on a date excludes NULL, so read any undated tail separately. */
async function* shortPages(
  lib: Library,
  choice: Choice,
  query: URLSearchParams,
  start: number,
  total: number
): AsyncGenerator<Short[]> {
  const sql = `${SHORT_PHOTOS} WHERE ${choice.where}`
  const { order, more } = orderOf(query)
  let last: Short | undefined
  let undated = false
  let read = start
  while (read < total) {
    let after = ''
    const values = [...choice.values]
    if (undated) {
      after = ' AND photos.taken IS NULL'
      if (last?.taken === null) {
        after += ' AND photos.id > ?'
        values.push(last.id)
      }
    } else if (last && last.taken !== null) {
      after = ' AND photos.taken <= ? AND (photos.taken < ? OR photos.id > ?)'
      values.push(last.taken, last.taken, last.id)
    }
    // The added date of a project is computed from its links, so it still uses offsets.
    values.push(...more)
    const offset = !last || order !== NEWEST ? read : 0
    if (offset) values.push(offset)
    const page = await lib.rows<Short>(
      `${sql}${after} ORDER BY ${order} LIMIT ${PAGE}${offset ? ' OFFSET ?' : ''}`,
      ...values
    )
    yield page
    read += page.length
    if (order !== NEWEST) {
      if (page.length < PAGE) break
      continue
    }
    if (page.length < PAGE) {
      if (!last || undated) break
      undated = true
    }
    last = page.at(-1) ?? last
    if (last?.taken === null) undated = true
  }
}

/** Decode the UUID directly into its final position, without 16 substrings per file. */
const HEX = new Uint8Array(128)
for (const [value, letter] of [...'0123456789abcdef'].entries()) {
  HEX[letter.charCodeAt(0)] = value
  HEX[letter.toUpperCase().charCodeAt(0)] = value
}

function putId(ids: Uint8Array, place: number, id: string) {
  let index = 0
  for (let byte = 0; byte < 16; byte++) {
    if (id[index] === '-') index++
    ids[place * 16 + byte] = (HEX[id.charCodeAt(index++)] << 4) | HEX[id.charCodeAt(index++)]
  }
}

/** The other way round, only for what the app has kept. */
function textIds(ids: string): string[] {
  const hex = Array.from(bytesOf(ids), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return Array.from({ length: hex.length / 32 }, (_, index) =>
    hex.slice(index * 32, (index + 1) * 32).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-')
  )
}

/** `GET /v1/image-hub/assets/compact` */
export async function compactPhotos(
  lib: Library,
  query: URLSearchParams,
  ask: Ask,
  /** For single photos, which find the place of a page. */
  askForPhotos: Ask,
  signal?: AbortSignal | null
): Promise<Response> {
  // A rename during an upload invalidates both the cursor and the rows already read.
  for (let attempt = 0; ; attempt++) {
    const revision = lib.now()
    const check = () => {
      signal?.throwIfAborted()
      if (lib.closed) throw new DOMException('Library closed', 'AbortError')
      if (lib.now() !== revision) throw new IdChanges()
    }
    check()
    try {
      return await compactAnswer(lib, query, ask, askForPhotos, check)
    } catch (error) {
      if (!(error instanceof IdChanges) || attempt) throw error
    }
  }
}

async function compactAnswer(
  lib: Library,
  query: URLSearchParams,
  ask: Ask,
  askForPhotos: Ask,
  check: () => void
): Promise<Response> {
  let choice = choiceOf(lib.scope, query)
  let total = choice ? await count(lib, choice) : 0
  check()
  const cursor = Number(query.get('cursor'))
  const offset = Number.isSafeInteger(cursor) && cursor > 0 ? cursor : 0
  const key = keyOf(query)
  // Without the server, these are all photos whose files are here, and not only what waits.
  let without = !lib.alone && offset > 0 && lib.without.has(key)
  const early = !lib.alone && !without && !total ? await ask(query) : undefined
  if (!choice) return lib.alone ? reply(NO_PHOTOS) : (early ?? ask(query))
  if (!total && !without && !(early && isWithoutServer(early))) return early ?? reply(NO_PHOTOS)

  const own = choice
  const waiting = total
  const member = query.get('member_of')
  const findStart = () => phonesBefore(lib, query, own, waiting, offset, askForPhotos)
  let start = lib.alone || without ? Math.min(offset, total) : await findStart()
  let answer: Response | undefined
  let server = NO_PHOTOS
  let listed: Set<string> | undefined
  for (let again = false; !lib.alone && !without; again = true) {
    check()
    const { cursor, before } = nextOf(lib, query, offset, offset - start)
    answer = await ask(fromPlace(query, cursor))
    noteStart(lib, query, offset, answer)
    if (isWithoutServer(answer)) {
      const kept = await keptPage(lib, query, offset, start, ask)
      answer = kept.answer
      if (!answer.ok && !isMissing(answer)) return answer
      without = true
      if (answer.ok) server = (await answer.json()) as CompactPhotoList
      server = withBefore(server, kept.before, member)
      listed = new Set(textIds(server.ids))
      break
    }
    // Without a connection, sent photos count as well, so this is only wrong with one.
    if (start > total) {
      lib.places.delete(key)
      throw new IdChanges()
    }
    if (!answer.ok) return answer
    server = (await answer.json()) as CompactPhotoList
    if (!isOutdated(lib, query, server.total) || again) {
      server = withBefore(server, before, member)
      break
    }
    start = await findStart()
    // Behind photos that waited, this answer begins too late, and those are outdated as well.
    if (offset - start === cursor) break
  }
  check()
  if (without) {
    choice = choiceOf(lib.scope, query, true)!
    total = await count(lib, choice)
    // The photos of the pages before come again, and the interface shows each of them once.
    start = listed ? 0 : Math.min(offset, total)
    check()
  }
  const times = new Float64Array(bytesOf(server.times).buffer)
  const kinds = bytesOf(server.kinds)
  const timeAt = (position: number) => {
    const time = times[position]
    // The clock of the camera, written as if it were UTC.
    return kinds[position] & IMPORT_DATE ? time : time + new Date(time).getTimezoneOffset() * 60_000
  }
  const byAdding = isByAdding(query)
  const ids = bytesOf(server.ids)
  const length = server.count + total - start
  const nextIds = new Uint8Array(length * 16)
  const nextTimes = new Float64Array(length)
  const nextKinds = new Uint8Array(length)
  const placeOf = new Uint32Array(server.count)
  const members = new Set(
    member
      ? (
          await lib.allRows<{ id: string }>(
            `SELECT photos.id ${FROM_LINKS} WHERE ${IN_PROJECT} ORDER BY photos.id`,
            lib.scope,
            member
          )
        ).map(({ id }) => id)
      : []
  )
  check()
  const nextMembers: number[] = []
  const seen: string[] = []
  let read = 0
  let place = 0
  let remote = 0
  // Copy a run of server photos at once. A tie still puts the server photo first.
  function copyServer(until?: number) {
    const from = remote
    while (remote < server.count) {
      if (until !== undefined && until > timeAt(remote)) break
      placeOf[remote] = place + remote - from
      remote++
    }
    if (from === remote) return
    nextIds.set(ids.subarray(from * 16, remote * 16), place * 16)
    nextTimes.set(times.subarray(from, remote), place)
    nextKinds.set(kinds.subarray(from, remote), place)
    place += remote - from
  }

  // Pack each block before fetching another. Only the IDs have to outlive the rows.
  for await (const page of shortPages(lib, choice, query, start, total)) {
    check()
    if (read + page.length > total - start) throw new IdChanges()
    read += page.length
    for (const photo of page) {
      if (listed?.has(photo.id)) continue
      if (!byAdding) copyServer(photo.taken ?? 0)
      seen.push(photo.id)
      putId(nextIds, place, photo.id)
      nextTimes[place] = wallMilliseconds(photo.taken ?? 0)
      nextKinds[place] = KINDS[typeOf(photo)] | (photo.onServer ? FROM_FILE : ON_PHONE)
      if (members.has(photo.id)) nextMembers.push(place)
      place++
    }
  }
  check()
  if (read !== total - start) throw new IdChanges()
  copyServer()
  for (const id of seen) lib.seen.add(id)
  const moved = (text: string) =>
    new Uint32Array(bytesOf(text).buffer).map((position) => placeOf[position])
  return reply(
    {
      total: server.total + (without ? seen.length : total),
      count: place,
      ids: textOf(nextIds.subarray(0, place * 16)),
      times: textOf(nextTimes.subarray(0, place)),
      kinds: textOf(nextKinds.subarray(0, place)),
      paired: textOf(moved(server.paired)),
      pairs: server.pairs,
      members: textOf(new Uint32Array([...moved(server.members), ...nextMembers]).sort()),
      ...(without && (!answer || isMissing(answer)) && { server_missing: true }),
    } satisfies CompactPhotoList,
    200,
    answer
  )
}

/** `GET /v1/image-hub/matches` */
export async function matches(lib: Library, query: URLSearchParams, ask: Ask): Promise<Response> {
  const choice = choiceOf(lib.scope, query)
  const found = choice
    ? await lib.allRows<Row & { id: string }>(
        `SELECT photos.id FROM photos WHERE ${choice.where} ORDER BY photos.id`,
        ...choice.values
      )
    : []
  const ids = found.map(({ id }) => id)
  if (lib.alone) return reply(ids)
  const answer = await ask(query)
  if (!answer.ok || !ids.length) return answer
  return reply([...new Set([...((await answer.json()) as string[]), ...ids])], 200, answer)
}
