import { fetchBackup, type BackupRule } from '../backup'
import type { Library } from './library'
import { marks as places, parts, refresh, type Refreshed, type Step } from './rows'
import { adopt } from './writes'

/** Brings the rows, the gallery and the rules of the backup together. */

/** Photos without a place in any list. Kept, so that open lists hear of a difference. */
type Known = { last: number; away: Set<string> }
const known = new WeakMap<Library, Known>()

async function look(lib: Library): Promise<Known> {
  const last = await lib.one<{ last: number | null }>('SELECT max(rowid) AS last FROM photos')
  const away = await lib.allRows<{ id: string }>(
    "SELECT id FROM photos WHERE scope = ? AND state <> 'here' AND onServer = 0 ORDER BY id",
    lib.scope
  )
  return { last: last?.last ?? 0, away: new Set(away.map(({ id }) => id)) }
}

/** The app has changed rows. It does not say which. */
export async function noteOutside(lib: Library): Promise<void> {
  const before = known.get(lib)
  const now = await look(lib)
  known.set(lib, now)
  if (!before) return
  const added = await lib.allRows<{ id: string }>(
    'SELECT id FROM photos WHERE scope = ? AND rowid > ? ORDER BY id',
    lib.scope,
    before.last
  )
  const moved = [
    ...[...now.away].filter((id) => !before.away.has(id)),
    ...[...before.away].filter((id) => !now.away.has(id)),
  ]
  lib.note([...added.map(({ id }) => id), ...moved])
}

/** Puts photos into the project of their rule, as the backup will do it on the server. */
export async function joinRules(lib: Library, rules: BackupRule[]): Promise<void> {
  const now = Date.now()
  const steps: Step[] = []
  for (const { id, project, title, projectGone } of rules) {
    if (!project) continue
    if (projectGone) {
      steps.push({
        sql: 'UPDATE projects SET gone = 1 WHERE scope = ? AND id = ?',
        values: [lib.scope, project],
      })
      continue
    }
    steps.push(
      {
        // The backup creates it on the server. Whether it is there, the next list says.
        sql: `INSERT OR IGNORE INTO projects (id, scope, title, createdAt, updatedAt, confirmed, gone)
              VALUES (?, ?, ?, ?, ?, 0, 0)`,
        values: [project, lib.scope, title ?? '', now, now],
      },
      {
        // A photo that the server has only counts if its changes still look for a project.
        sql: `INSERT OR IGNORE INTO inProjects (project, photo, addedAt, updatedAt)
              SELECT ?, id, ?, ? FROM photos WHERE scope = ? AND rule = ? AND state = 'here'
              AND (onServer = 0 OR id IN (SELECT changes.photo FROM changes
                   JOIN projects ON projects.id = changes.project AND projects.gone = 1
                   WHERE changes.scope = ? AND changes.photo IS NOT NULL))`,
        values: [project, now, now, lib.scope, id, lib.scope],
      }
    )
  }
  const results = await lib.write(steps)
  if (results.some(({ changed }) => changed)) {
    lib.places.clear()
    await adopt(lib)
  }
}

const MAX_ROUNDS = 100

/** Compares the library with the gallery until every file is known. */
export async function lookAtGallery(
  lib: Library,
  /** Another account may have come meanwhile, and the app looks for the present one. */
  isOpen: () => boolean
): Promise<Refreshed> {
  if (!known.has(lib)) known.set(lib, await look(lib))
  const all: Refreshed = { added: 0, gone: 0, back: 0, replaced: 0, left: 0 }
  for (let round = 0; round < MAX_ROUNDS && isOpen(); round += 1) {
    const found = await refresh()
    all.added += found.added
    all.gone += found.gone
    all.back += found.back
    all.replaced += found.replaced
    all.left = found.left
    if (!isOpen()) break
    await noteOutside(lib)
    if (!found.left) break
  }
  if (!isOpen()) return all
  const { rules = [] } = await fetchBackup().catch(() => ({ rules: [] }))
  await joinRules(lib, rules)
  return all
}

export type OddPhoto = {
  id: string
  name: string | null
  taken: number | null
  /** It has stars, edits or anything else that no server has. */
  changed: boolean
}

/** Photos that are gone from the gallery, or that the server has in its trash or has deleted. */
export async function photosInState(
  lib: Library,
  state: 'gone' | 'trashed' | 'deleted'
): Promise<OddPhoto[]> {
  const rows = await lib.allRows<Omit<OddPhoto, 'changed'> & { changed: number }>(
    `SELECT id, name, taken, EXISTS (SELECT 1 FROM changes WHERE changes.photo = photos.id
       AND changes.scope = photos.scope AND changes.kind <> 'link') AS changed
     FROM photos WHERE scope = ? AND state = ? AND onServer = 0 ORDER BY taken DESC, id`,
    lib.scope,
    state
  )
  return rows.map((row) => ({ ...row, changed: row.changed > 0 }))
}

/**
 * The user does not want the changes of these photos any more. Rows of photos that are gone from
 * the gallery go with them. Nothing happens in the gallery or on the server.
 */
export async function dropChanges(lib: Library, ids: readonly string[]): Promise<void> {
  for (const part of parts(ids)) {
    const list = places(part)
    const mine = `(SELECT id FROM photos WHERE scope = ? AND id IN (${list}))`
    // An upload has announced their edits, or may be about to. Then the server has to hear that
    // there are none, see `clearNote` in sync.ts.
    const announced = `(SELECT id FROM photos WHERE scope = ? AND id IN (${list}) AND state = 'here')`
    await lib.write([
      {
        sql: `UPDATE changes SET dataJson = '{"drop":true}' WHERE scope = ? AND kind = 'phone-edits'
              AND photo IN ${announced}`,
        values: [lib.scope, lib.scope, ...part],
      },
      {
        sql: `DELETE FROM changes WHERE scope = ? AND photo IN ${mine}
              AND NOT (kind = 'phone-edits' AND photo IN ${announced})`,
        values: [lib.scope, lib.scope, ...part, lib.scope, ...part],
      },
      {
        sql: `UPDATE inProjects SET rating = NULL, label = NULL, flag = NULL, editsJson = NULL
              WHERE photo IN ${mine}`,
        values: [lib.scope, ...part],
      },
      ...['inProjects', 'places'].map((table) => ({
        sql: `DELETE FROM ${table} WHERE photo IN
              (SELECT id FROM photos WHERE scope = ? AND state = 'gone' AND id IN (${list}))`,
        values: [lib.scope, ...part],
      })),
      {
        sql: `DELETE FROM photos WHERE scope = ? AND state = 'gone' AND id IN (${list})`,
        values: [lib.scope, ...part],
      },
    ])
  }
  ids.forEach((id) => lib.seen.delete(id))
  lib.held.clear()
  lib.note(ids)
}
