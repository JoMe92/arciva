import type { Library } from './library'
import { projectOf } from './projects'
import { refusal, reply } from './reply'
import { marks as places, NEW_ID, parts, type Step, type Value } from './rows'

/**
 * Without a server, the user takes photos out of a project or deletes one. The rules of the albums
 * would put all of it back at the next look at the gallery, so `facts` remembers it. The backup of
 * an account that takes the library over reads the photos that were taken out as well, see
 * `LibraryStore.kt`.
 */

/** `left/<project>/<photo>`, with what the photo had there, in case it comes back. */
const LEFT = 'left/'
const nameOf = (project: string, photo: string) => `${LEFT}${project}/${photo}`
/** IDs of projects have 36 characters. */
const PROJECT = `substr(f.name, ${LEFT.length + 1}, 36)`
const PHOTO = `substr(f.name, ${LEFT.length + 38})`

/** `deleted/<project>` */
const DELETED = 'deleted/'

/** In a statement: IDs of photos that were taken out, or that such a file has become since then. */
export const leftOut = (lib: Library, project: string) => {
  const out = `SELECT ${PHOTO} FROM facts f WHERE f.scope = ? AND f.name > ? AND f.name < ?`
  // The character after the slash.
  const values = [lib.scope, `${LEFT}${project}/`, `${LEFT}${project}0`]
  return {
    sql: `(${out} UNION SELECT o.replacedBy FROM photos o WHERE o.replacedBy IS NOT NULL AND o.id IN (${out}))`,
    values: [...values, ...values],
  }
}

/** In a statement, with the scope as its value: the user has taken this photo out of this project. */
export const isLeftOut = (project: string, photo: string) =>
  `EXISTS (SELECT 1 FROM facts f WHERE f.scope = ? AND f.name = '${LEFT}' || ${project} || '/' || ${photo})`

/** The project was deleted here, and nothing makes it again. */
export const isDeleted = async (lib: Library, project: string) =>
  Boolean(
    await lib.one(
      'SELECT 1 FROM facts WHERE scope = ? AND name = ?',
      lib.scope,
      `${DELETED}${project}`
    )
  )

/** An account has the project under another ID, or the server still has it. */
export const forgetDeleted = (scope: string): Step => ({
  sql: `DELETE FROM facts WHERE scope = ? AND name LIKE '${DELETED}%'`,
  values: [scope],
})

/** For a library that is copied with new IDs, while `facts` still name them. */
export const copyLeft = (
  from: string,
  to: string,
  mapped: (kind: 'photo' | 'project', id: string) => string
): Step => ({
  sql: `INSERT OR IGNORE INTO facts (scope, name, value)
        SELECT ?, '${LEFT}' || project || '/' || photo, value FROM
          (SELECT ${mapped('project', PROJECT)} AS project, ${mapped('photo', PHOTO)} AS photo, f.value
           FROM facts f WHERE f.scope = ? AND f.name LIKE '${LEFT}%')
        WHERE project IS NOT NULL AND photo IS NOT NULL`,
  values: [to, to, to, from],
})

const MARKS = ['rating', 'label', 'flag', 'editsJson', 'addedAt', 'updatedAt'] as const
type Marks = Record<(typeof MARKS)[number], Value>
type Change = { kind: string; dataJson: string | null; at: number }
type Kept = Marks & { changes?: Change[] }

/** `POST /v1/projects/{id}/assets:remove` */
export async function takeOut(lib: Library, project: string, ids: readonly string[]) {
  let changed = 0
  await lib.inTurn(async () => {
    for (const part of parts([...new Set(ids)])) {
      const mine = `project = ? AND photo IN (SELECT id FROM photos WHERE scope = ? AND id IN (${places(part)}))`
      const which = [project, lib.scope, ...part]
      const rows = await lib.allRows<Marks & { photo: string }>(
        `SELECT photo, ${MARKS.join(', ')} FROM inProjects WHERE ${mine} ORDER BY photo`,
        ...which
      )
      if (!rows.length) continue
      const changes = await lib.allRows<Change & { photo: string }>(
        `SELECT photo, kind, dataJson, at FROM changes WHERE scope = ? AND ${mine} ORDER BY at, id`,
        lib.scope,
        ...which
      )
      const byPhoto = new Map<string, Change[]>()
      for (const { photo, ...change } of changes)
        byPhoto.set(photo, [...(byPhoto.get(photo) ?? []), change])
      await lib.write([
        ...rows.map(({ photo, ...marks }) => ({
          sql: 'INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, ?)',
          values: [
            lib.scope,
            nameOf(project, photo),
            JSON.stringify({ ...marks, changes: byPhoto.get(photo) } satisfies Kept),
          ],
        })),
        { sql: `DELETE FROM changes WHERE scope = ? AND ${mine}`, values: [lib.scope, ...which] },
        { sql: `DELETE FROM inProjects WHERE ${mine}`, values: which },
      ])
      changed += rows.length
    }
  })
  told(lib, ids)
  return reply({ changed })
}

/** `POST /v1/projects/{id}/assets:restore`. With everything that the photos had there. */
export async function putBack(lib: Library, project: string, ids: readonly string[]) {
  let changed = 0
  await lib.inTurn(async () => {
    for (const part of parts([...new Set(ids)])) {
      const names = part.map((id) => nameOf(project, id))
      const rows = await lib.allRows<{ photo: string; value: string }>(
        `SELECT ${PHOTO} AS photo, f.value FROM facts f JOIN photos ON photos.id = ${PHOTO}
         AND photos.scope = f.scope WHERE f.scope = ? AND f.name IN (${places(names)}) ORDER BY 1`,
        lib.scope,
        ...names
      )
      if (!rows.length) continue
      const steps = rows.flatMap(({ photo, value }): Step[] => {
        const { changes = [], ...marks } = JSON.parse(value) as Kept
        return [
          {
            sql: `INSERT OR IGNORE INTO inProjects (project, photo, ${MARKS.join(', ')})
                  VALUES (?, ?, ${places(MARKS)})`,
            values: [project, photo, ...MARKS.map((name) => marks[name] ?? null)],
          },
          ...changes.map(({ kind, dataJson, at }) => ({
            sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
                  VALUES (${NEW_ID}, ?, ?, ?, ?, ?, ?)`,
            values: [lib.scope, kind, project, photo, dataJson, at],
          })),
          {
            sql: 'DELETE FROM facts WHERE scope = ? AND name = ?',
            values: [lib.scope, nameOf(project, photo)],
          },
        ]
      })
      await lib.write(steps)
      changed += rows.length
    }
  })
  if (changed) told(lib, ids)
  return reply({ changed })
}

function told(lib: Library, ids: readonly string[]) {
  lib.held.clear()
  lib.places.clear()
  lib.note(ids)
}

/**
 * `DELETE /v1/projects/{id}`. The photos stay in the library. As on the server, their stars, edits
 * and versions in this project are lost, which the interface has said before.
 */
export async function deleteHere(lib: Library, id: string, confirmed = ''): Promise<Response> {
  const row = await projectOf(lib, id)
  if (!row || row.gone) return refusal(404, 'Project not found')
  if (confirmed.trim() !== (row.title ?? '').trim())
    return refusal(400, 'Project title confirmation mismatch')
  const photos = await lib.allRows<{ id: string }>(
    'SELECT photo AS id FROM inProjects WHERE project = ? ORDER BY photo',
    id
  )
  await lib.inTurn(async () =>
    lib.write([
      { sql: 'DELETE FROM changes WHERE scope = ? AND project = ?', values: [lib.scope, id] },
      { sql: 'DELETE FROM inProjects WHERE project = ?', values: [id] },
      { sql: 'DELETE FROM projects WHERE scope = ? AND id = ?', values: [lib.scope, id] },
      {
        sql: 'DELETE FROM facts WHERE scope = ? AND name > ? AND name < ?',
        values: [lib.scope, `${LEFT}${id}/`, `${LEFT}${id}0`],
      },
      {
        sql: "INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, '1')",
        values: [lib.scope, `${DELETED}${id}`],
      },
    ])
  )
  told(
    lib,
    photos.map((photo) => photo.id)
  )
  return reply(null, 204)
}
