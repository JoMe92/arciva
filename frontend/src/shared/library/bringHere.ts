import type { AssetListItem } from '../api/assets'
import { requireBase } from '../api/base'
import type { ProjectApiResponse } from '../api/projects'
import { askServer } from '../api/send'
import { t } from '../i18n'
import type { Library } from './library'
import { waitingFields } from './projects'
import { marks as places, parts, type Step } from './rows'

/**
 * The library only has what the user has changed before the server got a photo. Everything later is
 * on the server. Before the phone goes on without it, the present projects, stars and edits of the
 * photos in its gallery are read once more, so that nobody goes on with old ones.
 */

const AT_THE_SAME_TIME = 4

async function read<T>(path: string): Promise<T | null> {
  const answer = await askServer(requireBase(path), { credentials: 'include' })
  // Somebody has deleted it just now.
  if (answer.status === 404) return null
  if (!answer.ok)
    throw new Error(t('Your server did not send the present stars and edits. Try again.'))
  return (await answer.json()) as T
}

const time = (value: string | null | undefined) => (value && Date.parse(value)) || Date.now()

/** Nothing where nobody has said anything. Otherwise every photo would count as a changed one. */
const marksOf = ({ rating, color_label, picked, rejected }: AssetListItem) => [
  rating || null,
  color_label && color_label !== 'None' ? color_label : null,
  rejected ? 'rejected' : picked ? 'picked' : null,
]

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

const NOT_WAITING = (kind: string) =>
  `NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = ? AND c.kind = '${kind}'
     AND c.project = inProjects.project AND c.photo = inProjects.photo)`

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

function photoSteps(lib: Library, project: string, items: readonly AssetListItem[]): Step[] {
  const update = (
    kind: string,
    names: string[],
    valuesOf: (item: AssetListItem) => (string | number | null)[]
  ) =>
    alike(items, valuesOf).flatMap((same) =>
      parts(same).map((part) => ({
        sql: `UPDATE inProjects SET ${names.map((name) => `${name} = ?`).join(', ')}
              WHERE project = ? AND photo IN (${places(part)}) AND ${NOT_WAITING(kind)}`,
        values: [...valuesOf(part[0]), project, ...part.map(({ id }) => id), lib.scope],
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
    ...update('phone-marks', ['rating', 'label', 'flag'], marksOf),
    ...update('phone-edits', ['editsJson'], ({ metadata_state }) => {
      const { quick_fix } = metadata_state?.edits ?? {}
      return [quick_fix ? JSON.stringify({ quick_fix }) : null]
    }),
  ]
}

export async function bringHere(lib: Library): Promise<void> {
  const rows = await lib.allRows<{ id: string }>(
    "SELECT id FROM photos WHERE scope = ? AND state = 'here' AND onServer = 1 ORDER BY id",
    lib.scope
  )
  if (!rows.length) return
  const mine = new Set(rows.map(({ id }) => id))
  const projects = ((await read<ProjectApiResponse[]>('/v1/projects')) ?? []).filter(
    ({ asset_count }) => asset_count
  )
  const waiting = await waitingFields(lib)
  const steps: Step[] = []
  const bring = async (project: ProjectApiResponse) => {
    const all = await read<AssetListItem[]>(`/v1/projects/${project.id}/assets`)
    if (!all) return
    const items = all.filter(({ id }) => mine.has(id))
    const there = new Set(items.map(({ id }) => id))
    const known = await lib.allRows<{ id: string }>(
      `SELECT i.photo AS id FROM inProjects i JOIN photos ON photos.id = i.photo
       WHERE photos.scope = ? AND photos.onServer = 1 AND i.project = ? ORDER BY i.photo`,
      lib.scope,
      project.id
    )
    if (items.length) steps.push(...projectSteps(lib, project, waiting.has(project.id)))
    steps.push(...photoSteps(lib, project.id, items))
    // Taken out of the project, on this phone or elsewhere. Not if something waits to add it.
    for (const part of parts(known.filter(({ id }) => !there.has(id))))
      steps.push({
        sql: `DELETE FROM inProjects WHERE project = ? AND photo IN (${places(part)})
              AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = ?
                AND c.project = inProjects.project AND c.photo = inProjects.photo)`,
        values: [project.id, ...part.map(({ id }) => id), lib.scope],
      })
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

/** In a statement about `projects` without an account: the server has it, so nobody makes it again. */
export const WAS_THERE = `EXISTS (SELECT 1 FROM facts f WHERE f.scope = ''
  AND f.name = '${WAS}project/' || projects.id)`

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
