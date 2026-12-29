import { fetchBackup, type BackupRule, type BackupStatus } from '../backup'
import { wasThere } from './bringHere'
import type { Library } from './library'
import { ITS_ID, keepCopies, withPhoneProject } from './phoneProject'
import { MADE_HERE } from './projects'
import { isDeleted, leftOut } from './leftOut'
import {
  marks as places,
  NEW_ID,
  parts,
  refresh,
  removedInGallery,
  type Refreshed,
  type Step,
} from './rows'
import { adopt, DROPPED } from './writes'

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

/**
 * The rules that count for this library. Those of another account or without a confirmation do
 * nothing here, and nobody else sees their projects. Null if the app does not say it.
 */
function rulesFor(lib: Library, status: BackupStatus | null): BackupRule[] | null {
  if (!status?.rules) return null
  if (lib.alone) return status.rules
  if (status.account === undefined) return null
  return status.account === lib.account ? status.rules : []
}

/** What the rules were like at the last look, in `facts`. */
type LastRules = [rule: string, project: string | null, albums: string[]][]

/**
 * Stars and edits need the photo in their project. If its rule does not lead there any more, the
 * backup does not put it there. So the interface does it, as for a project that the user has
 * chosen by hand.
 */
function leftBehind(lib: Library, rules: BackupRule[], last: LastRules, now: number): Step[] {
  const paths = rules
    .filter(({ project, projectGone }) => project && !projectGone)
    .map(({ id, project }) => `${id}/${project}`)
  const before = [...new Set(last.flatMap(([, project]) => project ?? []))]
  const from = `FROM inProjects i JOIN photos ON photos.id = i.photo
    JOIN projects p ON p.id = i.project AND p.scope = photos.scope AND p.gone = 0
    WHERE photos.scope = ? AND photos.state = 'here'
    AND coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL
    AND coalesce(photos.rule, '') || '/' || i.project NOT IN (${places(paths)})
    AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = photos.scope AND c.kind = 'link'
                    AND c.project = i.project AND c.photo = photos.id)
    AND (photos.onServer = 0 OR (i.project IN (${places(before)}) AND EXISTS (
      SELECT 1 FROM changes c WHERE c.scope = photos.scope AND c.project = i.project
      AND c.photo = photos.id AND c.kind IN ('phone-marks', 'phone-edits')
      AND coalesce(c.dataJson, '') NOT LIKE '%"base":%')))`
  const values = [lib.scope, ...paths, ...before]
  return [
    {
      // Only the backup would have made it. Nothing of it is different from what the server has.
      sql: `INSERT INTO changes (id, scope, kind, project, dataJson, at)
            SELECT ${NEW_ID}, scope, 'project', id, '{"changed":[]}', ? FROM projects
            WHERE scope = ? AND confirmed = 0 AND id IN (SELECT i.project ${from})
            AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = projects.scope
                            AND c.kind = 'project' AND c.project = projects.id)`,
      values: [now, lib.scope, ...values],
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
            SELECT ${NEW_ID}, photos.scope, 'link', i.project, photos.id, ? ${from}`,
      values: [now, ...values],
    },
  ]
}

/** Puts photos into the project of their rule, as the backup will do it on the server. */
export async function joinRules(lib: Library, rules: BackupRule[]): Promise<void> {
  const now = Date.now()
  const fact = await lib.one<{ value: string }>(
    "SELECT value FROM facts WHERE scope = ? AND name = 'rules'",
    lib.scope
  )
  const present = JSON.stringify(
    rules.map(({ id, project, albums }) => [id, project, [...(albums ?? [])].sort()])
  )
  const isNew = fact?.value !== present
  const steps: Step[] = []
  for (const { id, project, title, projectGone } of rules) {
    if (!project || (await isDeleted(lib, project))) continue
    const out = leftOut(lib, project)
    if (projectGone) {
      steps.push({
        // The backup cannot find a project that was made here and still has to be sent.
        sql: `UPDATE projects SET gone = 1 WHERE scope = ? AND id = ? AND NOT ${MADE_HERE}`,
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
        // A photo that the server has only counts if its changes still look for a project. Without a
        // server, its projects are those that it had there. If it had none, the app has one for it.
        sql: `INSERT OR IGNORE INTO inProjects (project, photo, addedAt, updatedAt)
              SELECT ?, id, ?, ? FROM photos WHERE scope = ? AND rule = ? AND state = 'here'
              AND (NOT ${wasThere('photo')}
                   OR (? = ${ITS_ID} AND id NOT IN (SELECT photo FROM inProjects)))
              AND (onServer = 0 OR id IN (SELECT changes.photo FROM changes
                   JOIN projects ON projects.id = changes.project AND projects.gone = 1
                   WHERE changes.scope = ? AND changes.photo IS NOT NULL))
              AND id NOT IN ${out.sql}`,
        values: [project, now, now, lib.scope, id, project, lib.scope, ...out.values],
      }
    )
  }
  // Photos may have been sent between the change of a rule and this look, but not later.
  const last = isNew ? (JSON.parse(fact?.value ?? '[]') as LastRules) : []
  // Without a server, nothing has to be sent. The first look with an account finds the same photos.
  if (!lib.alone) steps.push(...leftBehind(lib, rules, last, now))
  if (isNew)
    steps.push({
      sql: "INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, 'rules', ?)",
      values: [lib.scope, present],
    })
  const results = await lib.write(steps)
  if (results.some(({ changed }) => changed)) {
    lib.places.clear()
    lib.held.clear()
    await adopt(lib)
    // A changed rule moves photos that the lists know already. An open project has to hear of it.
    const joined = await lib.allRows<{ id: string }>(
      `SELECT i.photo AS id FROM inProjects i JOIN photos ON photos.id = i.photo
       WHERE photos.scope = ? AND i.addedAt = ?`,
      lib.scope,
      now
    )
    lib.note(joined.map(({ id }) => id))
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
  const status = await fetchBackup().catch(() => null)
  const rules = rulesFor(lib, status)
  if (rules && isOpen()) {
    const copies = (lib.alone && status?.copies) || []
    await joinRules(lib, lib.alone ? await withPhoneProject(lib, rules, copies) : rules)
    if (copies.length) await lib.write(keepCopies(copies))
  }
  return all
}

export type OddState = 'gone' | 'trashed' | 'deleted' | 'removed'

/**
 * Without a server: takes photos out of the library and its projects, or back into them. Their
 * files stay in the gallery. Stars and edits stay here, so nothing is lost by it.
 */
export async function setRemoved(lib: Library, ids: readonly string[], removed: boolean) {
  const [from, to] = removed ? ['here', 'removed'] : ['removed', 'here']
  await lib.write(
    parts(ids).map((part) => ({
      sql: `UPDATE photos SET state = ? WHERE scope = ? AND state = ? AND onServer = 0
            AND id IN (${places(part)})`,
      values: [to, lib.scope, from, ...part],
    }))
  )
  lib.held.clear()
  lib.note(ids)
}

export type OddPhoto = {
  id: string
  name: string | null
  taken: number | null
  /** It has stars, edits or anything else that no server has. */
  changed: boolean
}

/**
 * Photos that are gone from the gallery, that the server has in its trash or has deleted, or that
 * the user has removed and that are still in the gallery.
 */
export async function photosInState(lib: Library, state: OddState): Promise<OddPhoto[]> {
  const rows = await lib.allRows<Omit<OddPhoto, 'changed'> & { changed: number }>(
    `SELECT id, name, taken, EXISTS (SELECT 1 FROM changes WHERE changes.photo = photos.id
       AND changes.scope = photos.scope AND changes.kind <> 'link') AS changed
     FROM photos WHERE scope = ? AND state = ? AND onServer = 0 ORDER BY taken DESC, id`,
    lib.scope,
    state
  )
  // Nobody can bring back a photo whose file is in the trash of the phone.
  const there = state === 'removed' && rows.length ? new Set(await removedInGallery()) : null
  return rows
    .filter(({ id }) => !there || there.has(id))
    .map((row) => ({ ...row, changed: row.changed > 0 }))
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
        // What the server has got stays known, for edits that may follow.
        sql: `UPDATE changes SET dataJson = CASE
                WHEN dataJson LIKE '${DROPPED}%' THEN dataJson
                WHEN dataJson LIKE '{"base":%' THEN '${DROPPED},' || substr(dataJson, 2)
                ELSE '${DROPPED}}' END
              WHERE scope = ? AND kind = 'phone-edits' AND photo IN ${announced}`,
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
