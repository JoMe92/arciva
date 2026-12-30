import type { AssetListItem, ProjectChanges } from '../api/assets'
import type { ImageHubProject, ImageHubProjectListResponse } from '../api/hub'
import type { ProjectApiResponse, ProjectUpdatePayload } from '../api/projects'
import { NO_CONNECTION } from '../api/send'
import { captureTime } from '../captureTime'
import { newId } from '../newId'
import type { Library } from './library'
import { merged } from './lists'
import {
  countLinked,
  FROM_LINKS,
  IN_OLD_PROJECT,
  IN_PROJECT,
  linkedPhotos,
  linkedById,
  listItem,
  picture,
  utcTime,
  type LinkedRow,
  type PhotoSort,
} from './photos'
import { isMissing, isOld, isWithoutServer, refusal, reply } from './reply'
import { NEW_ID, type Step } from './rows'
import { sessionOf } from '../api/session'
import { noteGap } from '../serverGaps'
import { dataOf as contentOf, waitingMarks, type Waiting } from './waiting'

/** Projects of the phone, and photos of the phone in projects of the server. */

export type ProjectRow = {
  id: string
  title: string | null
  dataJson: string | null
  createdAt: number | null
  updatedAt: number | null
  confirmed: number
  gone: number
}

type ProjectData = Pick<ProjectApiResponse, 'client' | 'note' | 'tags' | 'archived'>
type Fetch = () => Promise<Response>

/**
 * A project that the server has deleted is not shown any more, not saved and not taken over. The
 * exception are photos `i` with changes that never reached the server: "This phone" shows them as
 * waiting, and nobody else has them.
 */
export const COUNTS = `(projects.gone = 0 OR EXISTS (SELECT 1 FROM changes c WHERE c.scope = projects.scope
  AND c.project = i.project AND c.photo = i.photo AND c.kind IN ('phone-marks', 'phone-edits', 'version')))`

/**
 * In a statement about `projects`: only the phone has it, until its change is sent. The project of
 * a rule does not count, as the backup may have made it already.
 */
export const MADE_HERE = `(projects.confirmed = 0 AND projects.gone = 0 AND EXISTS
  (SELECT 1 FROM changes c WHERE c.scope = projects.scope AND c.kind = 'project'
   AND c.project = projects.id AND c.dataJson IS NULL))`

export const projectOf = (lib: Library, id: string) =>
  lib.one<ProjectRow>('SELECT * FROM projects WHERE scope = ? AND id = ?', lib.scope, id)

const dataOf = (row: ProjectRow): Partial<ProjectData> => {
  try {
    return (JSON.parse(row.dataJson ?? '{}') ?? {}) as Partial<ProjectData>
  } catch {
    return {}
  }
}

type Field = 'title' | keyof ProjectData
export const FIELDS: Field[] = ['title', 'client', 'note', 'tags', 'archived']

/**
 * What the user has changed in projects that the server has to hear of, by project. All fields of
 * a project that was made here. The project of a rule can be on the server already, and then
 * everything else counts as it is there.
 */
export async function waitingFields(lib: Library): Promise<Map<string, Field[]>> {
  const rows = await lib.allRows<{ project: string; dataJson: string | null }>(
    "SELECT project, dataJson FROM changes WHERE scope = ? AND kind = 'project' ORDER BY at, id",
    lib.scope
  )
  return new Map(rows.map(({ project, dataJson }) => [project, fieldsOf(dataJson)]))
}
export const fieldsOf = (dataJson: string | null) =>
  contentOf<{ changed: Field[] }>(dataJson).changed ?? FIELDS

/** The values of these fields in the row of the phone. */
export function valuesOf(row: ProjectRow, fields: readonly Field[]) {
  const { client = null, note = null, tags = [], archived = false } = dataOf(row)
  const all = { title: row.title ?? '', client, note, tags, archived: Boolean(archived) }
  return Object.fromEntries(fields.map((name) => [name, all[name]])) as Partial<typeof all>
}

const COVER_ORDER = `AND coalesce(link.flag, '') <> 'rejected'
  ORDER BY coalesce(link.flag, '') = 'picked' DESC, link.addedAt DESC, photos.id`

/** The newest photo that nobody has rejected. A pick comes first, as on the server. */
async function coversOf(lib: Library, project: string, limit: number, old = false) {
  const rows = await lib.rows<Pick<LinkedRow, 'id' | 'width' | 'height'>>(
    `SELECT photos.id, photos.width, photos.height ${FROM_LINKS}
     WHERE ${old ? IN_OLD_PROJECT : IN_PROJECT} ${COVER_ORDER} LIMIT ?`,
    lib.scope,
    project,
    limit
  )
  return rows.map(coverOf)
}

const coverOf = (
  { id, width, height }: Pick<LinkedRow, 'id' | 'width' | 'height'>,
  order: number
) => ({
  asset_id: id,
  thumb_url: picture(id, 256),
  medium_url: picture(id, 512),
  grid_url: picture(id, 1024),
  on_phone: true,
  order,
  width,
  height,
})

const MAX_COVERS = 36

/** What the phone shows of a project. */
type Shown = { count: number; covers: ReturnType<typeof coverOf>[] }

const shownOf = async (
  lib: Library,
  project: string,
  covers: number,
  old = false
): Promise<Shown> => ({
  count: await countLinked(lib, project, old),
  covers: await coversOf(lib, project, covers, old),
})

const NOTHING: Shown = { count: 0, covers: [] }

/** The same of all projects, with one cover each. Every question to the app takes its time. */
async function allShown(lib: Library, old: boolean): Promise<Map<string, Shown>> {
  const here = `${FROM_LINKS} WHERE ${(old ? IN_OLD_PROJECT : IN_PROJECT).replace('link.project = ?', 'link.project = projects.id')}`
  const rows = await lib.allRows<{
    project: string
    count: number
    id: string | null
    width: number | null
    height: number | null
  }>(
    `SELECT found.project, found.count, cover.id, cover.width, cover.height FROM
       (SELECT projects.id AS project, (SELECT count(*) ${here}) AS count,
          (SELECT photos.id ${here} ${COVER_ORDER} LIMIT 1) AS cover
        FROM projects WHERE projects.scope = ?) found
     LEFT JOIN photos cover ON cover.id = found.cover ORDER BY found.project`,
    lib.scope,
    lib.scope,
    lib.scope
  )
  return new Map(
    rows.map(({ project, count, id, width, height }) => [
      project,
      { count, covers: id ? [coverOf({ id, width, height }, 0)] : [] },
    ])
  )
}

/** With `missing`, the server cannot say what else it has. */
async function projectAlone(lib: Library, row: ProjectRow, covers: number, missing = false) {
  return aloneAs(row, await shownOf(lib, row.id, covers, missing), await pairsStacked(lib), missing)
}

function aloneAs(row: ProjectRow, { count, covers }: Shown, stacked: boolean, missing = false) {
  const { client = null, note = null, tags = [], archived = false } = dataOf(row)
  return {
    id: row.id,
    title: row.title ?? '',
    client,
    note,
    created_at: utcTime(row.createdAt),
    updated_at: utcTime(row.updatedAt ?? row.createdAt),
    asset_count: count,
    preview_images: covers,
    stack_pairs_enabled: stacked,
    tags,
    archived,
    // One that was made here is not on the server yet, so nothing of it is missing.
    ...(missing && row.confirmed && { server_missing: true }),
  } satisfies ProjectApiResponse
}

/** With the photos that only the phone has, and with what the user has changed here. */
async function withPhones(
  lib: Library,
  project: ProjectApiResponse,
  covers: number,
  row: ProjectRow,
  fields: readonly Field[] = []
) {
  return withShown(project, await shownOf(lib, project.id, covers), row, fields)
}

function withShown(
  project: ProjectApiResponse,
  { count, covers }: Shown,
  row: ProjectRow,
  fields: readonly Field[] = []
) {
  const known = { ...project, ...valuesOf(row, fields) }
  if (!count) return known
  return {
    ...known,
    asset_count: project.asset_count + count,
    preview_images: project.preview_images.length ? project.preview_images : covers,
  }
}

/** As on the server, the files of a pair are two photos until the user wants something else. */
export const pairsStacked = async (lib: Library) =>
  (
    await lib.one<{ value: string }>(
      "SELECT value FROM facts WHERE scope = ? AND name = 'pairs'",
      lib.scope
    )
  )?.value === 'true'

/** The server has it. A title that waits here is newer than that of the server. */
const confirm = (lib: Library, { id, title }: Pick<ProjectApiResponse, 'id' | 'title'>): Step => ({
  sql: `UPDATE projects SET confirmed = 1, gone = 0, title = CASE WHEN EXISTS
          (SELECT 1 FROM changes c WHERE c.scope = projects.scope AND c.kind = 'project'
           AND c.project = projects.id) THEN title ELSE ? END
        WHERE scope = ? AND id = ?`,
  values: [title, lib.scope, id],
})

/** `GET /v1/projects` */
export async function listProjects(lib: Library, ask: Fetch): Promise<Response> {
  const rows = await lib.allRows<ProjectRow>(
    'SELECT * FROM projects WHERE scope = ? ORDER BY createdAt DESC, id',
    lib.scope
  )
  const answer = lib.alone ? undefined : await ask()
  const isGap = Boolean(answer && isMissing(answer))
  noteGap('projects', isGap)
  if (answer && ((!answer.ok && !isGap) || !rows.length)) return answer
  const server = answer?.ok ? ((await answer.json()) as ProjectApiResponse[]) : []
  const known = new Map(rows.map((row) => [row.id, row]))
  const waiting = await waitingFields(lib)
  if (answer?.ok && !isOld(answer) && (await isMine(lib))) {
    // Whoever has deleted a project of the server has not deleted the changes of its photos.
    const there = new Set(server.map(({ id }) => id))
    const steps = server.flatMap((project) => {
      const row = known.get(project.id)
      const isOther = row && row.title !== project.title && !waiting.has(row.id)
      return row && (!row.confirmed || row.gone || isOther) ? [confirm(lib, project)] : []
    })
    for (const row of rows)
      if (row.confirmed && !row.gone && !there.has(row.id)) {
        steps.push(goneStep(lib, row.id))
        row.gone = 1
      }
    await lib.write(steps)
  }
  const shown = await allShown(lib, isGap)
  const here = server.map((project) => {
    const row = known.get(project.id)
    return row
      ? withShown(project, shown.get(row.id) ?? NOTHING, row, waiting.get(row.id))
      : project
  })
  const listed = new Set(server.map(({ id }) => id))
  const others = rows.filter((row) => !row.gone && (!row.confirmed || isGap) && !listed.has(row.id))
  const stacked = await pairsStacked(lib)
  const alone = others.map((row) => aloneAs(row, shown.get(row.id) ?? NOTHING, stacked, isGap))
  const all = [...here, ...alone]
  all.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  return reply(all, 200, answer)
}

export const goneStep = (lib: Library, project: string): Step => ({
  sql: 'UPDATE projects SET gone = 1 WHERE scope = ? AND id = ?',
  values: [lib.scope, project],
})

/** The login of the page can be that of somebody else, whose server list says nothing here. */
export const isMine = async (lib: Library) =>
  !lib.closed && (await sessionOf(lib.account)) === 'mine' && !lib.closed

/**
 * Null if the server cannot be reached. Once it has said who is logged in, a change goes out
 * without another question, and the app answers it by itself with a 504. For a question, it says
 * that it has kept nothing.
 */
async function answerOf(ask: Fetch): Promise<Response | null> {
  try {
    const answer = await ask()
    return answer.status === 504 || isMissing(answer) ? null : answer
  } catch (error) {
    if (error instanceof Error && error.message === NO_CONNECTION) return null
    throw error
  }
}

/**
 * Asks the server for something of a project. Null if the server does not know the project, but
 * the phone does. One that only the phone has can be open without a connection.
 */
export async function askForProject(
  lib: Library,
  project: string,
  ask: Fetch
): Promise<Response | null> {
  if (lib.alone) return null
  const row = await projectOf(lib, project)
  if (!row || row.confirmed || row.gone) return ask()
  const answer = await answerOf(ask)
  return answer?.status === 404 ? null : answer
}

const missing = () => refusal(404, 'Project not found')

/** `GET /v1/projects/{id}` */
export async function getProject(lib: Library, id: string, ask: Fetch): Promise<Response> {
  const answer = await askForProject(lib, id, ask)
  if (answer) {
    const row = await projectOf(lib, id)
    if (answer.status === 404 && row?.confirmed && !row.gone && (await isMine(lib)))
      await lib.write([goneStep(lib, id)])
    if (isMissing(answer) && row && !row.gone)
      return reply(await projectAlone(lib, row, MAX_COVERS, true), 200, answer)
    if (!answer.ok || !row) return answer
    const project = (await answer.json()) as ProjectApiResponse
    if (!isOld(answer) && (!row.confirmed || row.gone)) await lib.write([confirm(lib, project)])
    const fields = (await waitingFields(lib)).get(id)
    return reply(await withPhones(lib, project, MAX_COVERS, row, fields), 200, answer)
  }
  const row = await projectOf(lib, id)
  if (!row || row.gone) return missing()
  return reply(await projectAlone(lib, row, MAX_COVERS))
}

type NewProject = { id?: string; title?: string } & Partial<ProjectData>

/** `POST /v1/projects`. Without a connection, the project is made here and follows later. */
export async function createProject(
  lib: Library,
  body: NewProject,
  askWith: (body: NewProject) => Promise<Response>
): Promise<Response> {
  // Sent twice, the server answers with the project that is there.
  const project = { ...body, id: body.id ?? newId() }
  if (!lib.alone) {
    const answer = await answerOf(() => askWith(project))
    if (answer) return answer
  }
  const title = project.title?.trim()
  if (!title) return refusal(422, 'A project needs a title.')
  const { client = null, note = null, tags = [] } = project
  const now = Date.now()
  await lib.write([
    {
      sql: `INSERT OR IGNORE INTO projects (id, scope, title, dataJson, createdAt, updatedAt, confirmed, gone)
            VALUES (?, ?, ?, ?, ?, ?, 0, 0)`,
      values: [
        project.id,
        lib.scope,
        title,
        JSON.stringify({ client: client || null, note: note || null, tags }),
        now,
        now,
      ],
    },
    projectChange(lib, project.id, now),
  ])
  const row = await projectOf(lib, project.id)
  return row
    ? reply(await projectAlone(lib, row, 1), 201)
    : refusal(409, 'Choose another id for the project.')
}

/** False for one that the server may not have yet, so that the backup makes it if needed. */
export async function isOnServer(lib: Library, id: string): Promise<boolean> {
  const row = await projectOf(lib, id)
  return !row || Boolean(row.confirmed || row.gone)
}

/** The project has to go to the server. With `changed`, only these fields of it. */
export const projectChange = (
  lib: Library,
  project: string,
  now: number,
  changed?: readonly Field[]
): Step => ({
  sql: `INSERT INTO changes (id, scope, kind, project, dataJson, at)
        SELECT ${NEW_ID}, scope, 'project', id, ?, ? FROM projects WHERE scope = ? AND id = ?
        AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = projects.scope
                        AND c.kind = 'project' AND c.project = projects.id)`,
  values: [changed ? JSON.stringify({ changed }) : null, now, lib.scope, project],
})

/** Puts what the user has just said into the row of the project. */
function valueStep(lib: Library, row: ProjectRow, body: ProjectUpdatePayload, now: number): Step {
  const { title, stack_pairs_enabled: _, ...rest } = body
  const data = { ...dataOf(row), ...rest }
  return {
    sql: 'UPDATE projects SET title = ?, dataJson = ?, updatedAt = ? WHERE scope = ? AND id = ?',
    values: [
      title ?? row.title,
      JSON.stringify({ ...data, client: data.client || null, note: data.note || null }),
      now,
      lib.scope,
      row.id,
    ],
  }
}

/** `PATCH /v1/projects/{id}` */
export async function updateProject(
  lib: Library,
  id: string,
  body: ProjectUpdatePayload,
  ask: Fetch
): Promise<Response> {
  const answer = await askForProject(lib, id, ask)
  if (answer) {
    if (!answer.ok) return answer
    const project = (await answer.json()) as ProjectApiResponse
    const known = await projectOf(lib, id)
    if (!known) return reply(project, 200, answer)
    const fields = (await waitingFields(lib)).get(id)
    await lib.write([
      confirm(lib, project),
      // What still waits here must not bring back what was there before.
      ...(fields ? [valueStep(lib, known, body, Date.now())] : []),
    ])
    const row = (await projectOf(lib, id)) ?? known
    return reply(await withPhones(lib, project, MAX_COVERS, row, fields), 200, answer)
  }
  const row = await projectOf(lib, id)
  if (!row || row.gone) return missing()
  const { stack_pairs_enabled } = body
  const now = Date.now()
  const change = await lib.one<{ dataJson: string | null }>(
    "SELECT dataJson FROM changes WHERE scope = ? AND kind = 'project' AND project = ?",
    lib.scope,
    id
  )
  const changed = FIELDS.filter(
    (name) => name in body || (change && fieldsOf(change.dataJson).includes(name))
  )
  await lib.write([
    valueStep(lib, row, body, now),
    ...(lib.alone && stack_pairs_enabled !== undefined
      ? [
          {
            sql: "INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, 'pairs', ?)",
            values: [lib.scope, String(stack_pairs_enabled)],
          },
        ]
      : []),
    {
      sql: `UPDATE changes SET at = ?, dataJson = CASE WHEN dataJson IS NULL THEN NULL ELSE ? END
            WHERE scope = ? AND kind = 'project' AND project = ?`,
      values: [now, JSON.stringify({ changed }), lib.scope, id],
    },
    ...(changed.length ? [projectChange(lib, id, now, changed)] : []),
  ])
  // It may have been refused before.
  lib.held.delete(id)
  return reply(await projectAlone(lib, (await projectOf(lib, id))!, MAX_COVERS))
}

/** `GET /v1/image-hub/projects`, only projects with photos. */
export async function hubProjects(
  lib: Library,
  query: URLSearchParams,
  ask: Fetch
): Promise<Response> {
  const answer = lib.alone ? undefined : await ask()
  const isGap = Boolean(answer && isMissing(answer))
  const rows = await lib.allRows<{
    id: string
    title: string
    n: number
    last: number
    confirmed: number
  }>(
    `SELECT projects.id, projects.title, (projects.confirmed = 1 OR NOT ${MADE_HERE}) AS confirmed,
       count(*) AS n, max(link.addedAt) AS last
     ${FROM_LINKS} JOIN projects ON projects.id = link.project
     WHERE projects.scope = ? AND projects.gone = 0 AND ${(isGap ? IN_OLD_PROJECT : IN_PROJECT).replace('link.project = ?', '1')}
     GROUP BY projects.id ORDER BY last DESC, projects.id`,
    lib.scope,
    lib.scope
  )
  if (answer && ((!answer.ok && !isGap) || !rows.length)) return answer
  const page = answer?.ok
    ? ((await answer.json()) as ImageHubProjectListResponse)
    : { projects: [], next_cursor: null }
  const here = new Map(rows.map((row) => [row.id, row]))
  const waiting = await waitingFields(lib)
  const cover = async (id: string) => (await coversOf(lib, id, 1, isGap))[0]?.thumb_url ?? null
  const projects: ImageHubProject[] = await Promise.all(
    page.projects.map(async (project) => {
      const row = here.get(project.project_id)
      here.delete(project.project_id)
      if (!row) return project
      return {
        ...project,
        ...(waiting.get(row.id)?.includes('title') && { name: row.title }),
        cover_thumb: project.cover_thumb ?? (await cover(row.id)),
        asset_count: project.asset_count + row.n,
      }
    })
  )
  const words = query.get('query')?.toLowerCase()
  const isFirst = !Number(query.get('cursor'))
  const list = new URLSearchParams(query)
  for (const name of ['cursor', 'limit']) list.delete(name)
  list.sort()
  // A project of the server may be on any page. If none has it, only the phone has photos for it,
  // and it comes with the last page.
  const listed = isFirst ? new Set<string>() : lib.listed.get(list.toString())
  page.projects.forEach(({ project_id }) => listed?.add(project_id))
  if (listed) lib.listed.set(list.toString(), listed)
  if (listed)
    for (const row of here.values()) {
      if (listed.has(row.id) || (row.confirmed ? page.next_cursor : !isFirst)) continue
      if (words && !row.title.toLowerCase().includes(words)) continue
      projects.push({
        project_id: row.id,
        name: row.title,
        cover_thumb: await cover(row.id),
        asset_count: row.n,
        updated_at: utcTime(row.last),
      })
    }
  projects.sort((a, b) => Date.parse(b.updated_at ?? '') - Date.parse(a.updated_at ?? ''))
  return reply({ ...page, projects, ...(isGap && { server_missing: true }) }, 200, answer)
}

// The photos of a project.

const nameOf = (item: AssetListItem) => (item.original_filename ?? '').toLowerCase()
const timeOf = (item: AssetListItem) =>
  Date.parse(captureTime(item.taken_at) ?? item.created_at ?? '') || 0

/** Whether a photo of the phone comes before one of the server. */
function comesFirst(sort: PhotoSort, phone: AssetListItem, server: AssetListItem): boolean {
  if (sort === 'added') return true
  if (sort === 'name') return nameOf(phone) < nameOf(server)
  const before = sort === 'newest' ? 1 : -1
  const difference = timeOf(phone) - timeOf(server)
  if (difference) return difference * before > 0
  const [name, other] = [phone.original_filename ?? '', server.original_filename ?? '']
  return sort === 'newest' ? name > other : name < other
}

const patched = (item: AssetListItem, waiting: Waiting | undefined): AssetListItem => {
  if (!waiting) return item
  const { edits, ...marks } = waiting
  return {
    ...item,
    ...marks,
    ...(edits !== undefined && { metadata_state: edits && { edits } }),
  }
}

/** Photos of the server with the changes that still wait here. */
export async function withWaitingEdits(lib: Library, project: string, items: AssetListItem[]) {
  const waiting = await waitingMarks(lib, project)
  return waiting.size
    ? items.map((item) => patched(item, waiting.get(`${project}/${item.id}`)))
    : items
}

async function photosOf(
  lib: Library,
  project: string,
  sort: PhotoSort,
  limit: number | undefined,
  ask: Fetch
): Promise<{ answer: Response } | { items: AssetListItem[]; answer?: Response }> {
  const answer = await askForProject(lib, project, ask)
  const isGap = Boolean(answer && isMissing(answer))
  noteGap(`project ${project}`, isGap)
  if (answer && !answer.ok && !isGap) return { answer }
  if (!answer || isGap) {
    const row = await projectOf(lib, project)
    if (!row || row.gone) return { answer: answer ?? missing() }
  }
  const rows = await linkedPhotos(lib, project, sort, {
    limit,
    old: Boolean(answer && isWithoutServer(answer)),
  })
  const server = answer?.ok
    ? await withWaitingEdits(lib, project, (await answer.json()) as AssetListItem[])
    : []
  // An upload may have ended a moment ago, and then the server has it too.
  const there = new Set(server.map(({ id }) => id))
  const phone = rows.filter(({ id }) => !there.has(id)).map(listItem)
  // Nobody knows whether the project is empty.
  if (isGap && !phone.length) return { answer: answer! }
  const { items } = merged(server, phone, (a, b) => comesFirst(sort, a, b), limit)
  return { items, answer: answer ?? undefined }
}

/** `GET /v1/projects/{id}/assets` */
export async function projectPhotos(
  lib: Library,
  project: string,
  query: URLSearchParams,
  ask: Fetch
): Promise<Response> {
  const sort = (query.get('sort') ?? 'added') as PhotoSort
  const found = await photosOf(lib, project, sort, Number(query.get('limit')) || undefined, ask)
  return 'items' in found ? reply(found.items, 200, found.answer) : found.answer
}

/** `GET /v1/projects/{id}/assets/order` */
export async function photoOrder(
  lib: Library,
  project: string,
  query: URLSearchParams,
  ask: Fetch,
  /** The whole list. IDs alone do not say where a photo of the phone belongs. */
  askForPhotos: Fetch
): Promise<Response> {
  const row = await projectOf(lib, project)
  if (!lib.alone && !(await countLinked(lib, project)) && (!row || row.confirmed)) {
    const answer = await ask()
    if (!isWithoutServer(answer)) return answer
  }
  const sort = (query.get('sort') ?? 'added') as PhotoSort
  const found = await photosOf(lib, project, sort, undefined, askForPhotos)
  return 'items' in found
    ? reply(
        found.items.map(({ id }) => id),
        200,
        found.answer
      )
    : found.answer
}

/** `GET /v1/projects/{id}/assets/changes` */
export async function projectChanges(
  lib: Library,
  project: string,
  query: URLSearchParams,
  ask: Fetch
): Promise<Response> {
  const number = lib.now()
  const since = query.get('since')
  const answer = await askForProject(lib, project, ask)
  if (answer && !answer.ok) return answer
  if (!answer) {
    const row = await projectOf(lib, project)
    if (!row || row.gone) return missing()
  }
  const server: ProjectChanges = answer
    ? ((await answer.json()) as ProjectChanges)
    : {
        until: new Date().toISOString(),
        complete: true,
        processing: 0,
        developing: 0,
        total: 0,
        items: [],
      }
  const total = server.total + (await countLinked(lib, project))
  const ids = since ? lib.since(since) : []
  lib.keepMoment(server.until, number)
  if (!ids) return reply({ ...server, total, items: [], complete: false }, 200, answer ?? undefined)
  const there = new Set(server.items.map(({ id }) => id))
  const rows = (await linkedById(lib, project, ids)).filter(
    ({ id, state, onServer }) => state === 'here' && !onServer && !there.has(id)
  )
  const items = [...(await withWaitingEdits(lib, project, server.items)), ...rows.map(listItem)]
  return reply({ ...server, total, items }, 200, answer ?? undefined)
}
