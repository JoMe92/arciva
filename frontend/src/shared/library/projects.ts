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
  IN_PROJECT,
  linkedPhotos,
  linkedById,
  listItem,
  picture,
  utcTime,
  type LinkedRow,
  type PhotoSort,
} from './photos'
import { isOld, refusal, reply } from './reply'
import { NEW_ID, type Step } from './rows'
import { waitingMarks, type Waiting } from './waiting'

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

export const projectOf = (lib: Library, id: string) =>
  lib.one<ProjectRow>('SELECT * FROM projects WHERE scope = ? AND id = ?', lib.scope, id)

const dataOf = (row: ProjectRow): Partial<ProjectData> => {
  try {
    return (JSON.parse(row.dataJson ?? '{}') ?? {}) as Partial<ProjectData>
  } catch {
    return {}
  }
}

/** The newest photo that nobody has rejected. A pick comes first, as on the server. */
async function coversOf(lib: Library, project: string, limit: number) {
  const rows = await lib.rows<Pick<LinkedRow, 'id' | 'width' | 'height'>>(
    `SELECT photos.id, photos.width, photos.height ${FROM_LINKS}
     WHERE ${IN_PROJECT} AND coalesce(link.flag, '') <> 'rejected'
     ORDER BY coalesce(link.flag, '') = 'picked' DESC, link.addedAt DESC, photos.id LIMIT ?`,
    lib.scope,
    project,
    limit
  )
  return rows.map(({ id, width, height }, order) => ({
    asset_id: id,
    thumb_url: picture(id, 256),
    medium_url: picture(id, 512),
    grid_url: picture(id, 1024),
    on_phone: true,
    order,
    width,
    height,
  }))
}

const MAX_COVERS = 36

async function projectAlone(lib: Library, row: ProjectRow, covers: number) {
  const { client = null, note = null, tags = [], archived = false } = dataOf(row)
  return {
    id: row.id,
    title: row.title ?? '',
    client,
    note,
    created_at: utcTime(row.createdAt),
    updated_at: utcTime(row.updatedAt ?? row.createdAt),
    asset_count: await countLinked(lib, row.id),
    preview_images: await coversOf(lib, row.id, covers),
    stack_pairs_enabled: await pairsStacked(lib),
    tags,
    archived,
  } satisfies ProjectApiResponse
}

/** With the photos that only the phone has. */
async function withPhones(lib: Library, project: ProjectApiResponse, covers: number) {
  const here = await countLinked(lib, project.id)
  if (!here) return project
  return {
    ...project,
    asset_count: project.asset_count + here,
    preview_images: project.preview_images.length
      ? project.preview_images
      : await coversOf(lib, project.id, covers),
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

const confirm = (lib: Library, { id, title }: Pick<ProjectApiResponse, 'id' | 'title'>): Step => ({
  sql: 'UPDATE projects SET confirmed = 1, gone = 0, title = ? WHERE scope = ? AND id = ?',
  values: [title, lib.scope, id],
})

/** `GET /v1/projects` */
export async function listProjects(lib: Library, ask: Fetch): Promise<Response> {
  const rows = await lib.allRows<ProjectRow>(
    'SELECT * FROM projects WHERE scope = ? ORDER BY createdAt DESC, id',
    lib.scope
  )
  const answer = lib.alone ? undefined : await ask()
  if (answer && (!answer.ok || !rows.length)) return answer
  const server = answer ? ((await answer.json()) as ProjectApiResponse[]) : []
  const known = new Map(rows.map((row) => [row.id, row]))
  if (answer && !isOld(answer)) {
    // Whoever has deleted a project of the server has not deleted the changes of its photos.
    const there = new Set(server.map(({ id }) => id))
    const steps = server.flatMap((project) => {
      const row = known.get(project.id)
      return row && (!row.confirmed || row.gone || row.title !== project.title)
        ? [confirm(lib, project)]
        : []
    })
    for (const row of rows)
      if (row.confirmed && !row.gone && !there.has(row.id)) {
        steps.push(goneStep(lib, row.id))
        row.gone = 1
      }
    await lib.write(steps)
  }
  const here = server.map((project) =>
    known.has(project.id) ? withPhones(lib, project, 1) : project
  )
  const others = rows.filter(
    (row) => !row.gone && !row.confirmed && !server.some(({ id }) => id === row.id)
  )
  const alone = others.map((row) => projectAlone(lib, row, 1))
  const all = await Promise.all([...here, ...alone])
  all.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
  return reply(all, 200, answer)
}

export const goneStep = (lib: Library, project: string): Step => ({
  sql: 'UPDATE projects SET gone = 1 WHERE scope = ? AND id = ?',
  values: [lib.scope, project],
})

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
  try {
    const answer = await ask()
    if (answer.status !== 404) return answer
    return null
  } catch (error) {
    if (error instanceof Error && error.message === NO_CONNECTION) return null
    throw error
  }
}

const missing = () => refusal(404, 'Project not found')

/** `GET /v1/projects/{id}` */
export async function getProject(lib: Library, id: string, ask: Fetch): Promise<Response> {
  const answer = await askForProject(lib, id, ask)
  if (answer) {
    const row = await projectOf(lib, id)
    if (answer.status === 404 && row?.confirmed && !row.gone) await lib.write([goneStep(lib, id)])
    if (!answer.ok || !row) return answer
    const project = (await answer.json()) as ProjectApiResponse
    if (!isOld(answer) && (!row.confirmed || row.gone)) await lib.write([confirm(lib, project)])
    return reply(await withPhones(lib, project, MAX_COVERS), 200, answer)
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
    try {
      return await askWith(project)
    } catch (error) {
      if (!(error instanceof Error) || error.message !== NO_CONNECTION) throw error
    }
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

/** The project as it is in its row has to go to the server. */
const projectChange = (lib: Library, project: string, now: number): Step => ({
  sql: `INSERT INTO changes (id, scope, kind, project, at)
        SELECT ${NEW_ID}, scope, 'project', id, ? FROM projects WHERE scope = ? AND id = ?
        AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = projects.scope
                        AND c.kind = 'project' AND c.project = projects.id)`,
  values: [now, lib.scope, project],
})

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
    await lib.write([confirm(lib, project)])
    return reply(await withPhones(lib, project, MAX_COVERS), 200, answer)
  }
  const row = await projectOf(lib, id)
  if (!row || row.gone) return missing()
  const { title, stack_pairs_enabled, ...rest } = body
  const data = { ...dataOf(row), ...rest }
  const now = Date.now()
  await lib.write([
    {
      sql: 'UPDATE projects SET title = ?, dataJson = ?, updatedAt = ? WHERE scope = ? AND id = ?',
      values: [
        title ?? row.title,
        JSON.stringify({ ...data, client: data.client || null, note: data.note || null }),
        now,
        lib.scope,
        id,
      ],
    },
    ...(lib.alone && stack_pairs_enabled !== undefined
      ? [
          {
            sql: "INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, 'pairs', ?)",
            values: [lib.scope, String(stack_pairs_enabled)],
          },
        ]
      : []),
    {
      sql: 'UPDATE changes SET at = ? WHERE scope = ? AND kind = ? AND project = ?',
      values: [now, lib.scope, 'project', id],
    },
    projectChange(lib, id, now),
  ])
  return reply(await projectAlone(lib, (await projectOf(lib, id))!, MAX_COVERS))
}

/** `GET /v1/image-hub/projects`, only projects with photos. */
export async function hubProjects(
  lib: Library,
  query: URLSearchParams,
  ask: Fetch
): Promise<Response> {
  const rows = await lib.allRows<{
    id: string
    title: string
    n: number
    last: number
    confirmed: number
  }>(
    `SELECT projects.id, projects.title, projects.confirmed, count(*) AS n, max(link.addedAt) AS last
     ${FROM_LINKS} JOIN projects ON projects.id = link.project
     WHERE projects.scope = ? AND projects.gone = 0 AND ${IN_PROJECT.replace('link.project = ?', '1')}
     GROUP BY projects.id ORDER BY last DESC, projects.id`,
    lib.scope,
    lib.scope
  )
  const answer = lib.alone ? undefined : await ask()
  if (answer && (!answer.ok || !rows.length)) return answer
  const page = answer
    ? ((await answer.json()) as ImageHubProjectListResponse)
    : { projects: [], next_cursor: null }
  const here = new Map(rows.map((row) => [row.id, row]))
  const cover = async (id: string) => (await coversOf(lib, id, 1))[0]?.thumb_url ?? null
  const projects: ImageHubProject[] = await Promise.all(
    page.projects.map(async (project) => {
      const row = here.get(project.project_id)
      here.delete(project.project_id)
      if (!row) return project
      return {
        ...project,
        cover_thumb: project.cover_thumb ?? (await cover(row.id)),
        asset_count: project.asset_count + row.n,
      }
    })
  )
  const words = query.get('query')?.toLowerCase()
  if (!Number(query.get('cursor')))
    for (const row of here.values()) {
      // A project of the server that is not on this page may be on the next one.
      if (row.confirmed && page.next_cursor) continue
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
  return reply({ ...page, projects }, 200, answer)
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
  if (answer && !answer.ok) return { answer }
  if (!answer) {
    const row = await projectOf(lib, project)
    if (!row || row.gone) return { answer: missing() }
  }
  const rows = await linkedPhotos(lib, project, sort, {
    limit,
    old: Boolean(answer && isOld(answer)),
  })
  const server = answer
    ? await withWaitingEdits(lib, project, (await answer.json()) as AssetListItem[])
    : []
  // An upload may have ended a moment ago, and then the server has it too.
  const there = new Set(server.map(({ id }) => id))
  const phone = rows.filter(({ id }) => !there.has(id)).map(listItem)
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
  if (!lib.alone && !(await countLinked(lib, project)) && (!row || row.confirmed)) return ask()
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
