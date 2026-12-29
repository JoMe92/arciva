import type { AssetListItem, SavedEdits } from '../api/assets'
import type { MergedPhoto, PhotoChange } from '../api/deviceChanges'
import type { EditVersion } from '../api/editVersions'
import { t } from '../i18n'
import { putBack } from './leftOut'
import { IdChanges, type Library, type PhoneKind } from './library'
import {
  adjustmentsOf,
  linkedById,
  linkOf,
  listItem,
  marksOf,
  photosById,
  type LinkRow,
  type MarkValues,
} from './photos'
import { askForProject, projectChange, projectOf } from './projects'
import { refusal, reply } from './reply'
import { checksum, marks as places, NEW_ID, parts, type Step, type Value } from './rows'
import { dataOf, MARKS, timesOf, type MarkName, type MarkTimes } from './waiting'

/**
 * Stars, flags, labels and edits of photos that the server does not have yet, and photos put into
 * projects. Each is written at once, together with a note that the server has to hear of it.
 */

type Adjustments = Record<string, unknown>
type Send = (body: unknown) => Promise<Response>

const GONE = 'The photo is no longer in this project.'
const NO_IMAGE = 'A file of these edits is missing.'

/** Stay if they are not mentioned, see `quick_fixes.py`. */
const KEPT = [
  'film',
  'layers',
  'retouch',
  'lut',
  'ownProfile',
  'calibration',
  'neutral',
  'look',
]

/** What the server keeps of adjustments: everything that is set. */
export function cleaned(adjustments: Adjustments): Adjustments {
  const isSet = (value: unknown) =>
    value !== null && value !== undefined && !(Array.isArray(value) && !value.length)
  return Object.fromEntries(Object.entries(adjustments).filter(([, value]) => isSet(value)))
}

/** Masks and patches are files of the server, which has none for these photos. */
const needsImages = (adjustments: unknown) => /"image":"/.test(JSON.stringify(adjustments ?? null))

const same = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const keys = Object.keys(a)
  return (
    Array.isArray(a) === Array.isArray(b) &&
    keys.length === Object.keys(b).length &&
    keys.every((key) => same((a as Adjustments)[key], (b as Adjustments)[key]))
  )
}

/** An empty object and not nothing, so that older edits of the same photo do not come back. */
const jsonOf = (adjustments: Adjustments) =>
  Object.keys(adjustments).length ? JSON.stringify({ quick_fix: adjustments }) : '{}'

/** The start of `dataJson` after `dropChanges`. SQLite of old phones knows no JSON. */
export const DROPPED = '{"drop":true'

/** Notes that the server has to hear of these photos in the project. */
export function changeSteps(
  lib: Library,
  kind: PhoneKind | 'link',
  project: string,
  ids: readonly string[],
  at: number
): Step[] {
  return parts(ids).flatMap((part) => [
    {
      // Whoever changes the photo again wants the new edits to be sent, see `dropChanges`.
      sql: `UPDATE changes SET at = ?, dataJson = CASE
              WHEN dataJson = '${DROPPED}}' THEN NULL
              WHEN dataJson LIKE '${DROPPED},%' THEN '{' || substr(dataJson, ${DROPPED.length + 2})
              ELSE dataJson END
            WHERE scope = ? AND kind = ? AND project = ? AND photo IN (${places(part)})`,
      values: [at, lib.scope, kind, project, ...part],
    },
    {
      // Not for an ID that has changed meanwhile.
      sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
            SELECT ${NEW_ID}, photos.scope, ?, ?, photos.id, ? FROM photos
            WHERE photos.scope = ? AND photos.id IN (${places(part)})
            AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = photos.scope AND c.kind = ?
                            AND c.project = ? AND c.photo = photos.id)`,
      values: [kind, project, at, lib.scope, ...part, kind, project],
    },
  ])
}

const saveSteps = (
  lib: Library,
  project: string,
  ids: readonly string[],
  set: Record<string, Value>,
  at: number
): Step[] => {
  const names = Object.keys(set)
  return parts(ids).map((part) => ({
    sql: `UPDATE inProjects SET ${names.map((name) => `${name} = ?`).join(', ')}, updatedAt = ?
          WHERE project = ? AND photo IN (SELECT id FROM photos WHERE scope = ? AND id IN (${places(part)}))`,
    values: [...Object.values(set), at, project, lib.scope, ...part],
  }))
}

/**
 * Writes changes of photos in a project. If the app has given one of them another ID since it was
 * looked for, nothing was written for it, and whoever asked has to ask again.
 */
async function writeFor(
  lib: Library,
  project: string,
  ids: readonly string[],
  steps: Step[]
): Promise<void> {
  const counts = parts(ids).map((part) => ({
    sql: `SELECT count(*) AS n FROM inProjects link JOIN photos ON photos.id = link.photo
          WHERE photos.scope = ? AND link.project = ? AND photos.id IN (${places(part)})`,
    values: [lib.scope, project, ...part],
  }))
  const results = await lib.write([...steps, ...counts])
  const found = results
    .slice(steps.length)
    .reduce((sum, { rows: [row] }) => sum + ((row as { n: number }).n ?? 0), 0)
  if (found < new Set(ids).size) throw new IdChanges()
}

type Split = {
  /** Their changes are kept here until the server has the photo. */
  phone: string[]
  server: string[]
  /** Photos of the server that the library knows. "Gone" drops none of their changes. */
  known: Set<string>
  /** Shown a moment ago, but without a row now. The new ID is on its way. */
  lost: string[]
}

/** Who has to hear of a change of these photos. */
async function split(lib: Library, project: string, ids: readonly string[]): Promise<Split> {
  const rows = new Map((await photosById(lib, ids)).map((row) => [row.id, row]))
  // Its last change is not there yet. The next one must not overtake it.
  const waiting = new Set(
    (
      await lib.rowsOf<{ photo: string }>(
        ids,
        `SELECT DISTINCT photo FROM changes WHERE scope = ? AND project = ?
         AND kind IN ('link', 'phone-marks', 'phone-edits') AND photo IN (IN)`,
        lib.scope,
        project
      )
    ).map(({ photo }) => photo)
  )
  const found: Split = { phone: [], server: [], known: new Set(), lost: [] }
  for (const id of ids) {
    const row = rows.get(id)
    if (row && (lib.alone || !row.onServer || waiting.has(id))) found.phone.push(id)
    else if (!row && (lib.alone || lib.seen.has(id))) found.lost.push(id)
    else {
      found.server.push(id)
      if (row) found.known.add(id)
    }
  }
  return found
}

/** Comes again in a moment, see `worthAnotherTry` in the outbox. */
const later = () => refusal(503, 'The photo gets another ID.')

/**
 * The server has the photo, and an earlier change is on its way there. Files of edits can only go
 * after it, so whoever asks comes again. Not if that change cannot be sent.
 */
const arrives = async (lib: Library, project: string, id: string) =>
  !lib.alone &&
  !lib.held.has(`${project}/${id}`) &&
  Boolean((await photosById(lib, [id]))[0]?.onServer)
const afterThat = () => refusal(503, t('The photo is just being saved. Try again in a moment.'))

/** The app reads the file once, so that no change is without the checksum of its photo. */
function wantChecksums(lib: Library, ids: readonly string[]) {
  void (async () => {
    const rows = (await photosById(lib, ids)).filter(({ sha256 }) => !sha256)
    if (rows.length) await checksum(rows.map(({ id }) => id))
  })().catch((error) => console.error('The checksum of a photo is missing', error))
}

const flagOf = ({ picked, rejected }: Pick<MarkValues, 'picked' | 'rejected'>) =>
  rejected ? 'rejected' : picked ? 'picked' : 'none'

type MarksBody = {
  asset_ids?: string[]
  rating?: number | null
  color_label?: string | null
  picked?: boolean | null
  rejected?: boolean | null
}

async function saveMarks(
  lib: Library,
  project: string,
  ids: readonly string[],
  body: MarksBody,
  at = Date.now()
): Promise<void> {
  const set: Record<string, Value> = {}
  if (body.rating != null) set.rating = Math.max(0, Math.min(5, body.rating))
  if (body.color_label != null) set.label = body.color_label
  const steps: Step[] = []
  // Taking away the X does not take away a pick.
  if (body.picked != null || body.rejected != null) {
    if (body.rejected || body.picked) set.flag = flagOf(body as MarkValues)
    else {
      const off = [
        ...(body.picked === false ? ['picked'] : []),
        ...(body.rejected === false ? ['rejected'] : []),
      ]
      for (const part of parts(ids))
        steps.push({
          sql: `UPDATE inProjects SET flag = 'none', updatedAt = ?
                WHERE project = ? AND coalesce(flag, 'none') IN ('none', ${places(off)})
                AND photo IN (SELECT id FROM photos WHERE scope = ? AND id IN (${places(part)}))`,
          values: [at, project, ...off, lib.scope, ...part],
        })
    }
  }
  const names = Object.keys(set) as MarkName[]
  if (names.length) steps.push(...saveSteps(lib, project, ids, set, at))
  if (!steps.length) return
  if (body.picked != null || body.rejected != null) names.push('flag')
  await lib.inTurn(async () =>
    writeFor(lib, project, ids, [
      ...steps,
      ...changeSteps(lib, 'phone-marks', project, ids, at),
      ...(await timeSteps(lib, project, ids, new Set(names), at)),
    ])
  )
  lib.release(project, ids)
  lib.note(ids, false)
}

/**
 * Each mark keeps the time at which it was set. Otherwise a new star would make an old pick new as
 * well, which then replaces what another device has said meanwhile.
 */
async function timeSteps(
  lib: Library,
  project: string,
  ids: readonly string[],
  names: Set<MarkName>,
  at: number
): Promise<Step[]> {
  type Known = { photo: string; dataJson: string | null; at: number }
  const known = await lib.rowsOf<Known>(
    ids,
    `SELECT photo, dataJson, at FROM changes WHERE scope = ? AND kind = 'phone-marks'
     AND project = ? AND photo IN (IN)`,
    lib.scope,
    project
  )
  type Data = { times: MarkTimes; base?: object }
  const byPhoto = new Map<string, Data>(ids.map((id) => [id, { times: {} }]))
  for (const row of known) {
    // Two rows of photos that became one.
    const { times, base } = byPhoto.get(row.photo)!
    const { base: other } = dataOf<Data>(row.dataJson)
    byPhoto.set(row.photo, {
      times: latest(times, timesOf(row)),
      ...((base || other) && { base: { ...base, ...other } }),
    })
  }
  const alike = new Map<string, string[]>()
  const now = Object.fromEntries([...names].map((name) => [name, at]))
  byPhoto.forEach(({ times, ...rest }, id) => {
    const dataJson = JSON.stringify({ times: { ...times, ...now }, ...rest })
    const same = alike.get(dataJson)
    if (same) same.push(id)
    else alike.set(dataJson, [id])
  })
  return [...alike].flatMap(([dataJson, photos]) =>
    parts(photos).map((part) => ({
      sql: `UPDATE changes SET dataJson = ? WHERE scope = ? AND kind = 'phone-marks'
            AND project = ? AND photo IN (${places(part)})`,
      values: [dataJson, lib.scope, project, ...part],
    }))
  )
}

export function latest(one: MarkTimes, two: MarkTimes): MarkTimes {
  const all = { ...one }
  for (const [name, time] of Object.entries(two) as [MarkName, number][])
    all[name] = Math.max(all[name] ?? 0, time)
  return all
}

async function saveEdits(
  lib: Library,
  project: string,
  id: string,
  adjustments: Adjustments,
  at: number
): Promise<void> {
  await writeFor(
    lib,
    project,
    [id],
    [
      ...saveSteps(lib, project, [id], { editsJson: jsonOf(adjustments) }, at),
      ...changeSteps(lib, 'phone-edits', project, [id], at),
    ]
  )
  lib.release(project, [id])
  lib.note([id], false)
}

/** When the marks and the edits of a photo were changed last. `updatedAt` stands for both. */
async function changedAt(lib: Library, { project, photo, ...link }: LinkRow) {
  const rows = await lib.rows<{ kind: string; at: number }>(
    `SELECT kind, max(at) AS at FROM changes WHERE scope = ? AND project = ? AND photo = ?
     AND kind IN ('phone-marks', 'phone-edits') GROUP BY kind`,
    lib.scope,
    project,
    photo
  )
  const { 'phone-marks': marked, 'phone-edits': edited } = Object.fromEntries(
    rows.map(({ kind, at }) => [kind, at])
  ) as Record<string, number | undefined>
  const row = link.updatedAt ?? 0
  return {
    marked: marked ?? ((link.rating ?? link.label ?? link.flag) !== null ? row : 0),
    edited: edited ?? (link.editsJson !== null ? row : 0),
  }
}

const itemsOf = async (lib: Library, project: string, ids: readonly string[]) =>
  (await linkedById(lib, project, ids)).map(listItem)

const inOrder = (ids: readonly string[], items: AssetListItem[]) => {
  const place = new Map(ids.map((id, index) => [id, index]))
  // The other file of a pair follows, as on the server.
  return items.sort((a, b) => (place.get(a.id) ?? Infinity) - (place.get(b.id) ?? Infinity) || 0)
}

const unlinked = async (lib: Library, project: string, ids: readonly string[]) => {
  const found = new Set((await linkedById(lib, project, ids)).map(({ id }) => id))
  return ids.filter((id) => !found.has(id))
}

const notLinked = (ids: string[]) =>
  refusal(404, `assets not linked to project: [${ids.map((id) => `'${id}'`).join(', ')}]`)

/**
 * The server says that these photos are not in the project. For photos that the library knows, the
 * change waits here from now on: `sync` finds out what has happened to them.
 */
async function keepLinks(lib: Library, project: string, ids: readonly string[], at: number) {
  await lib.write([
    // The next list of projects brings its title.
    knownProject(lib, project, '', at, true),
    ...parts(ids).map((part) => ({
      sql: `INSERT OR IGNORE INTO inProjects (project, photo, addedAt, updatedAt)
            SELECT ?, id, ?, ? FROM photos WHERE scope = ? AND id IN (${places(part)})`,
      values: [project, at, at, lib.scope, ...part],
    })),
  ])
}

/** `POST /v1/projects/{id}/assets/interactions:apply` */
export async function applyMarks(
  lib: Library,
  project: string,
  body: MarksBody,
  sendRest: Send
): Promise<Response> {
  const ids = [...new Set(body.asset_ids ?? [])]
  const { phone, server, known, lost } = await split(lib, project, ids)
  if (!phone.length && !lost.length && !known.size) return sendRest(body)
  if (lost.length && !lib.alone) return later()
  const missing = [...lost, ...(await unlinked(lib, project, phone))]
  if (missing.length) return notLinked(missing)
  await saveMarks(lib, project, phone, body)
  wantChecksums(lib, phone)
  const items = await itemsOf(lib, project, phone)
  if (!server.length) return reply({ items })
  const answer = await sendRest({ ...body, asset_ids: server })
  if (answer.status === 404 && known.size) {
    // One unknown photo refuses all of them, so the others get their own chance.
    const kept = [...known]
    await keepLinks(lib, project, kept, Date.now())
    await saveMarks(lib, project, kept, body)
    const others = server.filter((id) => !known.has(id))
    if (others.length) {
      const next = await sendRest({ ...body, asset_ids: others })
      if (!next.ok) return next
      items.push(...((await next.json()) as { items: AssetListItem[] }).items)
    }
    items.push(...(await itemsOf(lib, project, kept)))
    return reply({ items: inOrder(ids, items) })
  }
  if (!answer.ok) return answer
  const rest = (await answer.json()) as { items: AssetListItem[] }
  return reply({ items: inOrder(ids, [...items, ...rest.items]) }, 200, answer)
}

type EditItem = { asset_id: string; adjustments: Adjustments; age_seconds?: number }

/** `POST /v1/projects/{id}/assets/quick-fix:batch` */
export async function applyEdits(
  lib: Library,
  project: string,
  body: { items?: EditItem[] },
  sendRest: Send
): Promise<Response> {
  const all = body.items ?? []
  const ids = all.map(({ asset_id }) => asset_id)
  const { phone, server, known, lost } = await split(lib, project, ids)
  if (!phone.length && !lost.length && !known.size) return sendRest(body)
  if (lost.length && !lib.alone) return later()
  const here = new Set(phone)
  for (const { asset_id, adjustments } of all)
    if (here.has(asset_id) && needsImages(adjustments) && (await arrives(lib, project, asset_id)))
      return afterThat()
  const saved: string[] = []
  const refused: SavedEdits['refused'] = lost.map((asset_id) => ({ asset_id, reason: GONE }))

  const save = async ({ asset_id: id, adjustments, age_seconds: age }: EditItem) => {
    const refuse = (reason: string) => void refused.push({ asset_id: id, reason })
    const link = await linkOf(lib, project, id)
    if (!link) return refuse(GONE)
    if (needsImages(adjustments)) return refuse(NO_IMAGE)
    const before = adjustmentsOf(link.editsJson) ?? {}
    const kept = Object.fromEntries(
      KEPT.filter((name) => !(name in adjustments)).map((name) => [name, before[name]])
    )
    const next = cleaned({ ...adjustments, ...kept })
    const at = Date.now() - (age ?? 0) * 1000
    if (age !== undefined && age !== null && !same(next, before))
      if ((await changedAt(lib, link)).edited > at)
        return refuse('The photo was changed on another device meanwhile.')
    await saveEdits(lib, project, id, next, at)
    saved.push(id)
  }
  for (const item of all) if (here.has(item.asset_id)) await save(item)
  wantChecksums(lib, saved)

  const others = all.filter(({ asset_id }) => server.includes(asset_id))
  let rest: SavedEdits = { items: [], refused: [] }
  if (others.length) {
    const answer = await sendRest({ ...body, items: others })
    if (answer.status !== 404 || !known.size) {
      if (!answer.ok) return answer
      rest = (await answer.json()) as SavedEdits
    } else rest.refused = others.map(({ asset_id }) => ({ asset_id, reason: GONE }))
    const gone = rest.refused.filter(
      ({ asset_id, reason }) => reason === GONE && known.has(asset_id)
    )
    if (gone.length) {
      const back = new Set(gone.map(({ asset_id }) => asset_id))
      await keepLinks(lib, project, [...back], Date.now())
      for (const item of others)
        if (back.has(item.asset_id)) await save({ ...item, age_seconds: undefined })
      rest.refused = rest.refused.filter(({ asset_id }) => !back.has(asset_id))
    }
  }
  const items = [...(await itemsOf(lib, project, saved)), ...rest.items]
  return reply({
    items: inOrder(ids, items),
    refused: [...refused, ...rest.refused],
  } satisfies SavedEdits)
}

/** `POST /v1/device-changes`: what waited in the outbox. */
export async function mergeChanges(
  lib: Library,
  body: { photos?: PhotoChange[]; device?: string },
  sendRest: Send
): Promise<Response> {
  const photos = body.photos ?? []
  const byProject = new Map<string, string[]>()
  for (const { project_id, asset_id } of photos)
    byProject.set(project_id, [...(byProject.get(project_id) ?? []), asset_id])
  const phone = new Set<string>()
  const known = new Set<string>()
  for (const [project, ids] of byProject) {
    const parts = await split(lib, project, ids)
    if (parts.lost.length && !lib.alone) return later()
    for (const id of [...parts.phone, ...parts.lost]) phone.add(`${project}/${id}`)
    for (const id of parts.known) known.add(`${project}/${id}`)
  }
  if (!phone.size && !known.size) return sendRest(body)
  const keyOf = ({ project_id, asset_id }: { project_id: string; asset_id: string }) =>
    `${project_id}/${asset_id}`
  for (const photo of photos)
    if (phone.has(keyOf(photo)) && needsImages(photo.edits?.now))
      if (await arrives(lib, photo.project_id, photo.asset_id)) return afterThat()
  const results = new Map<string, MergedPhoto>()
  for (const photo of photos)
    if (phone.has(keyOf(photo))) results.set(keyOf(photo), await mergeOne(lib, photo, body.device))
  wantChecksums(
    lib,
    photos.filter((photo) => phone.has(keyOf(photo))).map(({ asset_id }) => asset_id)
  )
  const others = photos.filter((photo) => !phone.has(keyOf(photo)))
  if (others.length) {
    const answer = await sendRest({ ...body, photos: others })
    if (!answer.ok) return answer
    const merged = (await answer.json()) as MergedPhoto[]
    for (const result of merged) {
      const key = keyOf(result)
      if (result.result !== 'gone' || !known.has(key)) {
        results.set(key, result)
        continue
      }
      await keepLinks(lib, result.project_id, [result.asset_id], Date.now())
      const photo = others.find((one) => keyOf(one) === key)!
      results.set(key, await mergeOne(lib, photo, body.device, true))
    }
  }
  return reply(photos.flatMap((photo) => results.get(keyOf(photo)) ?? []))
}

const utcName = (source: string, time: number) =>
  `${source}, ${new Date(time).toISOString().slice(0, 19).replace('T', ' ')} UTC`

/** As `device_changes.py` does it, for a photo whose state is here. */
export async function mergeOne(
  lib: Library,
  { project_id: project, asset_id: id, marks, edits }: PhotoChange,
  device = '',
  /** What is here is no state that anybody has seen. */
  always = false
): Promise<MergedPhoto> {
  const done = { project_id: project, asset_id: id }
  const link = await linkOf(lib, project, id)
  if (!link) return { ...done, result: 'gone' }
  if (needsImages(edits?.now)) return { ...done, result: 'images_missing' }
  const { marked, edited: known } = await changedAt(lib, link)
  if (marks) {
    const at = Date.parse(marks.changed_at)
    const now = marksOf(link)
    const present = { ...now, flag: flagOf(now) }
    const values = Object.entries(marks.now).filter(
      ([name, value]) =>
        always ||
        at >= marked ||
        (marks.base as Record<string, unknown>)[name] === present[name as keyof typeof present] ||
        value === undefined
    )
    const { flag, ...rest } = Object.fromEntries(values) as PhotoMarks
    if (values.length)
      await saveMarks(
        lib,
        project,
        [id],
        { ...rest, ...(flag && { picked: flag === 'picked', rejected: flag === 'rejected' }) },
        at
      )
  }
  let version: string | null = null
  if (edits) {
    const at = Date.parse(edits.changed_at)
    const current = adjustmentsOf(link.editsJson) ?? {}
    const next = cleaned(edits.now ?? {})
    if (always || !same(next, current)) {
      if (!always && !same(cleaned(edits.base ?? {}), current)) {
        const [name, lost] =
          at < known ? [utcName(device, at), next] : [utcName('Arciva', known), current]
        version = name
        await putVersion(lib, project, id, { name, adjustments: lost })
        if (at < known) return { ...done, result: 'saved', version }
      }
      await saveEdits(lib, project, id, next, at)
    }
  }
  return { ...done, result: 'saved', version }
}
type PhotoMarks = Pick<MarksBody, 'rating' | 'color_label'> & { flag?: string }

type LinkBody = {
  asset_ids?: string[]
  inheritance?: Record<string, string | null>
  inherit_latest?: boolean
}

/** `POST /v1/projects/{id}/assets:link` */
export async function linkPhotos(
  lib: Library,
  project: string,
  body: LinkBody,
  sendRest: Send,
  getProject: () => Promise<Response>,
  /** Sends a project that only the phone has. */
  sendProject: () => Promise<unknown>
): Promise<Response> {
  const ids = [...new Set(body.asset_ids ?? [])]
  const rows = new Map((await photosById(lib, ids)).map((row) => [row.id, row]))
  const phone = ids.filter((id) => rows.has(id) && !rows.get(id)!.onServer)
  const server = ids.filter((id) => !rows.has(id) || rows.get(id)!.onServer)
  if (!phone.length && !lib.alone) {
    const row = await projectOf(lib, project)
    if (row && !row.confirmed && !row.gone) {
      await lib.write([projectChange(lib, project, Date.now(), [])])
      await sendProject()
    }
    const answer = await sendRest(body)
    if (answer.ok) await joinOrphans(lib, project, ids, getProject)
    return answer
  }
  if (lib.alone && server.length)
    return refusal(404, `assets not found: [${server.map((id) => `UUID('${id}')`).join(', ')}]`)

  const answer = await askForProject(lib, project, getProject)
  if (answer && !answer.ok) return answer
  const row = await projectOf(lib, project)
  if (!answer && (!row || row.gone)) return refusal(404, 'Project not found')
  // Whoever had taken them out finds them again as they were.
  await putBack(lib, project, phone)
  const now = Date.now()
  const steps: Step[] = []
  if (!row) {
    const { title } = (await answer!.json()) as { title: string }
    steps.push(knownProject(lib, project, title, now, true))
  }
  // Only the backup would have made the project of a rule, with the first photo that it sends.
  else if (!row.confirmed) steps.push(projectChange(lib, project, now, []))
  const missing = new Set(await unlinked(lib, project, phone))
  const added = phone.filter((id) => missing.has(id))
  for (const id of added) {
    const from = await sourceOf(lib, project, id, body)
    steps.push({
      sql: `INSERT OR IGNORE INTO inProjects (project, photo, rating, label, flag, editsJson, addedAt, updatedAt)
            SELECT ?, id, ?, ?, ?, ?, ?, ? FROM photos WHERE scope = ? AND id = ?`,
      values: [
        project,
        from?.rating ?? null,
        from?.label ?? null,
        from?.flag ?? null,
        from?.editsJson ?? null,
        now,
        now,
        lib.scope,
        id,
      ],
    })
    if (from && (from.rating ?? from.label ?? from.flag) !== null)
      steps.push(...changeSteps(lib, 'phone-marks', project, [id], now))
    if (from?.editsJson) steps.push(...changeSteps(lib, 'phone-edits', project, [id], now))
  }
  steps.push(...changeSteps(lib, 'link', project, added, now))
  if (added.length) await writeFor(lib, project, added, steps)
  else await lib.write(steps)
  lib.held.delete(project)
  lib.release(project, added)
  await adopt(lib)
  lib.note(added)
  wantChecksums(lib, added)

  const items = await itemsOf(lib, project, phone)
  let linked = added.length
  if (server.length) {
    if (row && !row.confirmed) await sendProject()
    const rest = await sendRest({ ...body, asset_ids: server })
    if (!rest.ok) return rest
    const more = (await rest.json()) as { linked: number; items: AssetListItem[] }
    linked += more.linked
    items.push(...more.items)
  }
  return reply({ linked, duplicates: ids.length - linked, items: inOrder(ids, items) })
}

/** Photos of the server whose changes wait since their project was deleted. They follow now. */
async function joinOrphans(
  lib: Library,
  project: string,
  ids: readonly string[],
  getProject: () => Promise<Response>
) {
  const orphans = await lib.rowsOf<{ photo: string }>(
    ids,
    `SELECT DISTINCT changes.photo AS photo FROM changes
     JOIN projects ON projects.id = changes.project AND projects.gone = 1
     WHERE changes.scope = ? AND changes.photo IN (IN)`,
    lib.scope
  )
  if (!orphans.length) return
  const answer = await getProject()
  if (!answer.ok) return
  const { title } = (await answer.json()) as { title: string }
  const now = Date.now()
  await lib.write([knownProject(lib, project, title, now, true)])
  await keepLinks(
    lib,
    project,
    orphans.map(({ photo }) => photo),
    now
  )
  await adopt(lib)
}

/** A project of the server that a photo of the phone is in. */
export const knownProject = (
  lib: Library,
  id: string,
  title: string,
  now: number,
  confirmed: boolean
): Step => ({
  sql: `INSERT OR IGNORE INTO projects (id, scope, title, createdAt, updatedAt, confirmed, gone)
        VALUES (?, ?, ?, ?, ?, ?, 0)`,
  values: [id, lib.scope, title, now, now, confirmed],
})

/** The project whose stars and edits a photo starts with. */
async function sourceOf(
  lib: Library,
  project: string,
  id: string,
  { inheritance, inherit_latest }: LinkBody
): Promise<LinkRow | undefined> {
  const from = inheritance?.[id]
  if (from) return linkOf(lib, from, id)
  if (!inherit_latest) return undefined
  return lib.one<LinkRow>(
    `SELECT link.* FROM inProjects link JOIN photos ON photos.id = link.photo
     WHERE photos.scope = ? AND link.photo = ? AND link.project <> ?
     ORDER BY link.addedAt DESC LIMIT 1`,
    lib.scope,
    id,
    project
  )
}

/**
 * Changes of a project that was deleted go to another project of the photo, if there is one now.
 * What was said there counts, as it was said later.
 */
export async function adopt(lib: Library): Promise<void> {
  const orphans = await lib.allRows<{ photo: string; old: string; next: string | null }>(
    `SELECT DISTINCT changes.photo AS photo, changes.project AS old,
       (SELECT i.project FROM inProjects i JOIN projects p ON p.id = i.project
        WHERE i.photo = changes.photo AND p.scope = changes.scope AND p.gone = 0
        ORDER BY i.addedAt DESC LIMIT 1) AS next
     FROM changes JOIN projects ON projects.id = changes.project AND projects.gone = 1
       AND projects.scope = changes.scope
     WHERE changes.scope = ? AND changes.photo IS NOT NULL
     ORDER BY changes.photo, changes.project`,
    lib.scope
  )
  const found = orphans.filter(({ next }) => next)
  if (!found.length) return
  for (const { photo, old, next } of found) {
    const [lost, now] = await Promise.all([linkOf(lib, old, photo), linkOf(lib, next!, photo)])
    const adjustments = adjustmentsOf(lost?.editsJson ?? null)
    // Both projects have edits of their own, and nothing gets lost.
    if (adjustments && now?.editsJson && !same(adjustments, adjustmentsOf(now.editsJson)))
      await putVersion(lib, next!, photo, {
        name: utcName('Arciva', lost?.updatedAt ?? Date.now()),
        adjustments,
      })
    await lib.inTurn(async () =>
      lib.write([
        ...(await takenSteps(lib, { project: old, photo }, { project: next!, photo })),
        ...adoptSteps(lib, photo, old, next!),
      ])
    )
  }
  lib.held.clear()
  lib.note(found.map(({ photo }) => photo))
}

type Place = { project: string; photo: string }

/**
 * Marks move to a place that has none of the kind yet. If that has a waiting change of its own,
 * the change has to name them, or they would count as sent. Before the marks are moved. With `at`,
 * they were said just now.
 */
export async function takenSteps(
  lib: Library,
  from: Place,
  to: Place,
  at?: number
): Promise<Step[]> {
  type Row = { id: string; dataJson: string | null; at: number }
  const changesOf = ({ project, photo }: Place) =>
    lib.rows<Row>(
      `SELECT id, dataJson, at FROM changes WHERE scope = ? AND kind = 'phone-marks'
       AND project = ? AND photo = ? ORDER BY at, id`,
      lib.scope,
      project,
      photo
    )
  const [old, own, before, now] = await Promise.all([
    changesOf(from),
    changesOf(to),
    linkOf(lib, from.project, from.photo),
    linkOf(lib, to.project, to.photo),
  ])
  if (!own.length || (!old.length && at === undefined)) return []
  const times = old.map(timesOf).reduce(latest, {})
  const latestOld = Math.max(0, ...old.map((row) => row.at))
  const taken = Object.fromEntries(
    MARKS.filter((name) => before?.[name] != null && now?.[name] == null).map((name) => [
      name,
      at ?? times[name] ?? latestOld,
    ])
  )
  if (!Object.keys(taken).length) return []
  const row = own.at(-1)!
  return [
    {
      // Another time, so that an answer that is on its way does not remove it.
      sql: 'UPDATE changes SET dataJson = ?, at = ? WHERE scope = ? AND id = ?',
      values: [
        JSON.stringify({ ...dataOf(row.dataJson), times: latest(timesOf(row), taken) }),
        Math.max(row.at, latestOld) + 1,
        lib.scope,
        row.id,
      ],
    },
  ]
}

const adoptSteps = (lib: Library, photo: string, old: string, next: string): Step[] => {
  const before = (name: string) =>
    `${name} = coalesce(${name}, (SELECT o.${name} FROM inProjects o WHERE o.project = ? AND o.photo = ?))`
  return [
    {
      sql: `UPDATE inProjects SET ${['rating', 'label', 'flag', 'editsJson'].map(before).join(', ')}
            WHERE project = ? AND photo IN (SELECT id FROM photos WHERE scope = ? AND id = ?)`,
      values: [old, photo, old, photo, old, photo, old, photo, next, lib.scope, photo],
    },
    {
      // The new project has its own note about the photo.
      sql: `DELETE FROM changes WHERE scope = ? AND photo = ? AND project = ? AND (kind = 'link'
            OR (kind <> 'version' AND kind IN (SELECT c.kind FROM changes c WHERE c.scope = ?
                AND c.photo = ? AND c.project = ?)))`,
      values: [lib.scope, photo, old, lib.scope, photo, next],
    },
    {
      sql: 'UPDATE changes SET project = ?, dataJson = CASE WHEN kind = ? THEN dataJson END WHERE scope = ? AND photo = ? AND project = ?',
      values: [next, 'version', lib.scope, photo, old],
    },
    {
      sql: `DELETE FROM inProjects WHERE project = ? AND photo IN
            (SELECT id FROM photos WHERE scope = ? AND id = ?)`,
      values: [old, lib.scope, photo],
    },
  ]
}

// Versions of the edits. Until the server has them, they are changes that wait.

type VersionRow = { id: string; dataJson: string }

async function versionRows(lib: Library, project: string, photo: string) {
  const rows = await lib.allRows<VersionRow>(
    `SELECT id, dataJson FROM changes WHERE scope = ? AND kind = 'version' AND project = ?
     AND photo = ? ORDER BY at, id`,
    lib.scope,
    project,
    photo
  )
  return rows.map(({ id, dataJson }) => ({
    id,
    ...(JSON.parse(dataJson) as Pick<EditVersion, 'name' | 'adjustments'>),
  }))
}

async function putVersion(
  lib: Library,
  project: string,
  photo: string,
  { name, adjustments }: Pick<EditVersion, 'name' | 'adjustments'>
): Promise<EditVersion> {
  const old = (await versionRows(lib, project, photo)).find((version) => version.name === name)
  const dataJson = JSON.stringify({ name, adjustments: cleaned(adjustments) })
  await lib.write([
    old
      ? {
          // With its time, so that an answer for the old one does not remove it.
          sql: 'UPDATE changes SET dataJson = ?, at = max(at + 1, ?) WHERE scope = ? AND id = ?',
          values: [dataJson, Date.now(), lib.scope, old.id],
        }
      : {
          sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
                SELECT ${NEW_ID}, scope, 'version', ?, id, ?, ? FROM photos WHERE scope = ? AND id = ?`,
          values: [project, dataJson, Date.now(), lib.scope, photo],
        },
  ])
  return (await versionRows(lib, project, photo)).find((version) => version.name === name)!
}

/** `/v1/projects/{id}/assets/{id}/versions`. Null if the server has the photo. */
export async function versions(
  lib: Library,
  project: string,
  photo: string,
  method: string,
  id: string | undefined,
  body: Pick<EditVersion, 'name' | 'adjustments'>
): Promise<Response | null> {
  const { phone } = await split(lib, project, [photo])
  const name = body.name?.trim().replace(/\s+/g, ' ')
  // One of the same name still waits, and would replace a newer one on the server.
  const waits =
    method === 'PUT' && (await versionRows(lib, project, photo)).some((row) => row.name === name)
  if (!phone.length && !waits && !lib.alone) return null
  if (!(await linkOf(lib, project, photo))) return refusal(404, 'Photo not found in this project')
  if (method === 'GET') return reply(await versionRows(lib, project, photo))
  if (method === 'PUT') {
    if (!name) return refusal(422, 'A version needs a name.')
    if (needsImages(body.adjustments))
      return (await arrives(lib, project, photo)) ? afterThat() : refusal(422, NO_IMAGE)
    lib.release(project, [photo])
    return reply(await putVersion(lib, project, photo, { ...body, name }))
  }
  const [{ changed }] = await lib.write([
    {
      sql: "DELETE FROM changes WHERE scope = ? AND kind = 'version' AND project = ? AND photo = ? AND id = ?",
      values: [lib.scope, project, photo, id ?? ''],
    },
  ])
  return changed ? reply(null, 204) : refusal(404, 'Version not found')
}
