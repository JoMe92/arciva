import type { AssetListItem } from '../api/assets'
import { requireBase } from '../api/base'
import type { ProjectApiResponse } from '../api/projects'
import { askServer } from '../api/send'
import { t } from '../i18n'
import type { Library } from './library'
import { goneStep, waitingFields } from './projects'
import { marks as places, parts, type Step } from './rows'
import { asOnPhone } from './turning'
import { timesOf, type MarkName } from './waiting'

/**
 * The library only has what the user has changed before the server got a photo. Everything later is
 * on the server. Before the phone goes on without it, the present projects, stars and edits of the
 * photos in its gallery are read once more, so that nobody goes on with old ones.
 */

const AT_THE_SAME_TIME = 4

/** Null if the server does not have it, for example because somebody has deleted it just now. */
async function read<T>(path: string): Promise<T | null> {
  const answer = await askServer(requireBase(path), { credentials: 'include' })
  if (answer.status === 404) return null
  if (!answer.ok) throw notNow()
  return (await answer.json()) as T
}
const notNow = () =>
  new Error(t('Your server did not send the present stars and edits. Try again.'))

const time = (value: string | null | undefined) => (value && Date.parse(value)) || Date.now()

/** Nothing where nobody has said anything. Otherwise every photo would count as a changed one. */
const marksOf = ({ rating, color_label, picked, rejected }: AssetListItem): Marks => ({
  rating: rating || null,
  label: color_label && color_label !== 'None' ? color_label : null,
  flag: rejected ? 'rejected' : picked ? 'picked' : null,
})
type Marks = Record<MarkName, string | number | null>

/** Marks that the server does not have yet, by project and photo. They are newer. */
async function waitingMarks(lib: Library): Promise<Map<string, Partial<Marks>>> {
  type Found = Marks & { project: string; photo: string; dataJson: string | null; at: number }
  const rows = await lib.allRows<Found>(
    `SELECT c.project, c.photo, c.dataJson, c.at, i.rating, i.label, i.flag FROM changes c
     JOIN inProjects i ON i.project = c.project AND i.photo = c.photo
     WHERE c.scope = ? AND c.kind = 'phone-marks' ORDER BY c.at, c.id`,
    lib.scope
  )
  const found = new Map<string, Partial<Marks>>()
  for (const row of rows) {
    const key = `${row.project}/${row.photo}`
    const names = (Object.keys(timesOf(row)) as MarkName[]).filter((name) => row[name] !== null)
    found.set(key, {
      ...found.get(key),
      ...Object.fromEntries(names.map((name) => [name, row[name]])),
    })
  }
  return found
}

/** Photos with the same values share a statement, as most of them have none. */
function alike<T>(items: readonly T[], valuesOf: (item: T) => (string | number | null)[]) {
  const found = new Map<string, T[]>()
  for (const item of items) {
    const key = JSON.stringify(valuesOf(item))
    const same = found.get(key)
    if (same) same.push(item)
    else found.set(key, [item])
  }
  return [...found.values()]
}

const NO_EDITS_WAIT = `NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = ?
  AND c.kind = 'phone-edits' AND c.project = inProjects.project AND c.photo = inProjects.photo)`

function projectSteps(
  lib: Library,
  { id, title, client, note, tags, archived, created_at, updated_at }: ProjectApiResponse,
  isWaiting: boolean
): Step[] {
  const data = JSON.stringify({ client, note, tags, archived })
  return [
    {
      sql: `INSERT OR IGNORE INTO projects (id, scope, title, dataJson, createdAt, updatedAt, confirmed, gone)
            VALUES (?, ?, ?, ?, ?, ?, 1, 0)`,
      values: [id, lib.scope, title, data, time(created_at), time(updated_at)],
    },
    // What waits here is newer.
    ...(isWaiting
      ? []
      : [
          {
            sql: `UPDATE projects SET title = ?, dataJson = ?, confirmed = 1, gone = 0
                  WHERE scope = ? AND id = ?`,
            values: [title, data, lib.scope, id],
          },
        ]),
  ]
}

function photoSteps(
  lib: Library,
  project: string,
  items: readonly AssetListItem[],
  waiting: ReadonlyMap<string, Partial<Marks>>
): Step[] {
  const update = (
    names: string[],
    valuesOf: (item: AssetListItem) => (string | number | null)[],
    unlessItWaits = ''
  ) =>
    alike(items, valuesOf).flatMap((same) =>
      parts(same).map((part) => ({
        sql: `UPDATE inProjects SET ${names.map((name) => `${name} = ?`).join(', ')}
              WHERE project = ? AND photo IN (${places(part)}) ${unlessItWaits && ` AND ${unlessItWaits}`}`,
        values: [
          ...valuesOf(part[0]),
          project,
          ...part.map(({ id }) => id),
          ...(unlessItWaits ? [lib.scope] : []),
        ],
      }))
    )
  return [
    ...alike(items, ({ created_at }) => [time(created_at)]).flatMap((same) =>
      parts(same).map((part) => ({
        sql: `INSERT OR IGNORE INTO inProjects (project, photo, addedAt, updatedAt)
              SELECT ?, id, ?, ? FROM photos WHERE scope = ? AND id IN (${places(part)})`,
        values: [
          project,
          time(part[0].created_at),
          time(part[0].created_at),
          lib.scope,
          ...part.map(({ id }) => id),
        ],
      }))
    ),
    ...update(['rating', 'label', 'flag'], (item) => {
      const { rating, label, flag } = { ...marksOf(item), ...waiting.get(`${project}/${item.id}`) }
      return [rating, label, flag]
    }),
    ...update(
      ['editsJson'],
      ({ metadata_state, turn }) => {
        const quick_fix = metadata_state?.edits?.quick_fix as object | null | undefined
        return [quick_fix ? JSON.stringify({ quick_fix: asOnPhone(quick_fix, turn) }) : null]
      },
      NO_EDITS_WAIT
    ),
  ]
}

export async function bringHere(lib: Library): Promise<void> {
  const rows = await lib.allRows<{ id: string }>(
    "SELECT id FROM photos WHERE scope = ? AND state = 'here' AND onServer = 1 ORDER BY id",
    lib.scope
  )
  if (!rows.length) return
  const mine = new Set(rows.map(({ id }) => id))
  const waiting = await waitingFields(lib)
  const marked = await waitingMarks(lib)
  const projects = await read<ProjectApiResponse[]>('/v1/projects')
  if (!projects) throw notNow()
  const listed = new Set(projects.map(({ id }) => id))
  const before = await lib.allRows<{ id: string; confirmed: number }>(
    'SELECT id, confirmed FROM projects WHERE scope = ? AND gone = 0 ORDER BY id',
    lib.scope
  )
  const isKnown = new Set(before.map(({ id }) => id))
  // One that was made here still waits for the server, and that of a rule for the backup.
  const steps: Step[] = before
    .filter(({ id, confirmed }) => confirmed && !listed.has(id))
    .map(({ id }) => goneStep(lib, id))
  // Taken out of the project, on this phone or elsewhere. Not if something waits to add it.
  const takeOut = async (project: string, there: ReadonlySet<string> = new Set()) => {
    const known = await lib.allRows<{ id: string }>(
      `SELECT i.photo AS id FROM inProjects i JOIN photos ON photos.id = i.photo
       WHERE photos.scope = ? AND photos.onServer = 1 AND i.project = ? ORDER BY i.photo`,
      lib.scope,
      project
    )
    for (const part of parts(known.filter(({ id }) => !there.has(id))))
      steps.push({
        sql: `DELETE FROM inProjects WHERE project = ? AND photo IN (${places(part)})
              AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = ?
                AND c.project = inProjects.project AND c.photo = inProjects.photo)`,
        values: [project, ...part.map(({ id }) => id), lib.scope],
      })
  }
  for (const { id, confirmed } of before)
    if (!listed.has(id) && (confirmed || !waiting.has(id))) await takeOut(id)
  const bring = async (project: ProjectApiResponse) => {
    if (!project.asset_count && !isKnown.has(project.id)) return
    const all = project.asset_count
      ? await read<AssetListItem[]>(`/v1/projects/${project.id}/assets`)
      : []
    if (!all) {
      if (!isKnown.has(project.id)) return
      steps.push(goneStep(lib, project.id))
      return takeOut(project.id)
    }
    const items = all.filter(({ id }) => mine.has(id))
    if (items.length || isKnown.has(project.id))
      steps.push(...projectSteps(lib, project, waiting.has(project.id)))
    steps.push(...photoSteps(lib, project.id, items, marked))
    await takeOut(project.id, new Set(items.map(({ id }) => id)))
  }
  const queue = [...projects]
  await Promise.all(
    Array.from({ length: AT_THE_SAME_TIME }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await bring(next)
    })
  )
  // Each is right by itself, and the values are the present ones. So nothing is half done.
  for (const part of parts(steps, 200)) await lib.write(part)
  lib.noteAll()
}

/** Remembers what the server has, while the phone has the library alone. */
const WAS = 'was.'

/** In a statement about photos or projects: the server has it, although it counts as of the phone. */
export const wasThere = (kind: 'photo' | 'project') =>
  `EXISTS (SELECT 1 FROM facts f WHERE f.scope = ${kind}s.scope
     AND f.name = '${WAS}${kind}/' || ${kind}s.id)`

/**
 * Without a server, everything is a photo or project of the phone. Files that are only on the
 * server stay out of its lists.
 */
export const ownSteps = (): Step[] => [
  {
    sql: `INSERT OR REPLACE INTO facts (scope, name, value)
          SELECT '', '${WAS}photo/' || id, '1' FROM photos
          WHERE scope = '' AND state = 'here' AND onServer = 1`,
  },
  {
    sql: `INSERT OR REPLACE INTO facts (scope, name, value)
          SELECT '', '${WAS}project/' || id, '1' FROM projects
          WHERE scope = '' AND confirmed = 1 AND gone = 0`,
  },
  { sql: "UPDATE photos SET onServer = 0 WHERE scope = '' AND state = 'here' AND onServer = 1" },
  { sql: "UPDATE projects SET confirmed = 0 WHERE scope = '' AND confirmed = 1 AND gone = 0" },
]

/** Back with the account, as before. Otherwise the app would send all of it again. */
export const sharedSteps = (scope: string): Step[] => [
  ...[
    ['photos', 'onServer', 'photo'],
    ['projects', 'confirmed', 'project'],
  ].map(([table, name, kind]) => ({
    sql: `UPDATE ${table} SET ${name} = 1 WHERE scope = ? AND EXISTS
          (SELECT 1 FROM facts f WHERE f.scope = ? AND f.name = '${WAS}${kind}/' || ${table}.id)`,
    values: [scope, scope],
  })),
  { sql: `DELETE FROM facts WHERE scope = ? AND name LIKE '${WAS}%'`, values: [scope] },
]
