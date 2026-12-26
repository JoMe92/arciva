import type { Library } from './library'
import { NEW_ID, type Step } from './rows'

/**
 * The libraries of other servers and accounts on this phone. Each stays as it is, and nobody sees
 * its rows. The user can take one over into the library that is open.
 */

export type OtherLibrary = {
  scope: string
  /** Empty for the library that began without a server. */
  server: string
  photos: number
  /** Photos with stars or edits. */
  changed: number
}

const serverOf = (scope: string) => scope.slice(0, scope.lastIndexOf(' ') + 1).trim()

/**
 * Libraries that may be offered. Those of other accounts of this server are left out: they belong
 * to somebody else, who should not even be named.
 */
export async function otherLibraries(lib: Library): Promise<OtherLibrary[]> {
  const rows = await lib.allRows<{ scope: string; photos: number; changed: number }>(
    `SELECT scope, count(*) AS photos, sum(EXISTS (SELECT 1 FROM inProjects i
       WHERE i.photo = photos.id AND coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL))
       AS changed
     FROM photos WHERE scope <> ? GROUP BY scope ORDER BY scope`,
    lib.scope
  )
  return rows
    .map((row) => ({ ...row, server: serverOf(row.scope) }))
    .filter(({ server }) => server !== serverOf(lib.scope))
}

/** The rows of the statement name the old and the new ID of a photo or project. */
const mapped = (kind: 'photo' | 'project', id: string) =>
  `(SELECT value FROM facts WHERE scope = ? AND name = 'take.${kind}/' || ${id})`

/** What nobody has to send any more, as the library belonged to nobody before. */
function moveSteps(from: string, to: string): Step[] {
  return [
    ...['photos', 'projects', 'changes'].map((table) => ({
      sql: `UPDATE ${table} SET scope = ? WHERE scope = ?`,
      values: [to, from],
    })),
    { sql: 'UPDATE OR IGNORE facts SET scope = ? WHERE scope = ?', values: [to, from] },
  ]
}

/** Copies with new IDs. The other library keeps its rows, and stays locked. */
function copySteps(from: string, to: string): Step[] {
  const forget: Step = {
    sql: "DELETE FROM facts WHERE scope = ? AND name LIKE 'take.%'",
    values: [to],
  }
  const change = (kind: string, condition: string): Step => ({
    sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
          SELECT ${NEW_ID}, ?, '${kind}', i.project, i.photo, coalesce(i.updatedAt, i.addedAt, 0)
          FROM inProjects i JOIN projects p ON p.id = i.project AND p.scope = ?
          JOIN photos ON photos.id = i.photo AND photos.scope = ?
          WHERE (${condition}) AND i.project IN
            (SELECT value FROM facts WHERE scope = ? AND name LIKE 'take.project/%')
          AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = p.scope AND c.kind = '${kind}'
                          AND c.project = i.project AND c.photo = i.photo)`,
    values: [to, to, to, to],
  })
  return [
    forget,
    {
      // The gallery may have been looked at already. Then the same photo has a row here.
      sql: `INSERT INTO facts (scope, name, value)
            SELECT ?, 'take.photo/' || old.id, coalesce(
              (SELECT new.id FROM photos new WHERE new.scope = ? AND new.sha256 = old.sha256),
              (SELECT new.id FROM photos new WHERE new.scope = ? AND new.state = 'here'
                 AND new.taken = old.taken AND new.name = old.name AND new.size = old.size
                 AND (new.sha256 IS NULL OR old.sha256 IS NULL)),
              ${NEW_ID})
            FROM photos old WHERE old.scope = ?`,
      values: [to, to, to, from],
    },
    {
      sql: `INSERT INTO facts (scope, name, value)
            SELECT ?, 'take.project/' || id, ${NEW_ID} FROM projects WHERE scope = ?`,
      values: [to, from],
    },
    {
      // What another server says about its trash does not count here.
      sql: `INSERT OR IGNORE INTO photos (id, scope, state, sha256, name, type, size, width, height,
              taken, added, album, kind, rule, replacedBy, onServer)
            SELECT ${mapped('photo', 'photos.id')}, ?,
              CASE WHEN state IN ('trashed', 'deleted') THEN 'here' ELSE state END, sha256, name,
              type, size, width, height, taken, added, album, kind, rule,
              CASE WHEN replacedBy IS NULL THEN NULL ELSE ${mapped('photo', 'replacedBy')} END, 0
            FROM photos WHERE scope = ?`,
      values: [to, to, to, from],
    },
    {
      // A file has one place. If the other library is opened again, it finds its files again.
      sql: `UPDATE places SET photo = ${mapped('photo', 'photo')}
            WHERE photo IN (SELECT id FROM photos WHERE scope = ?)`,
      values: [to, from],
    },
    {
      sql: `INSERT INTO projects (id, scope, title, dataJson, createdAt, updatedAt, confirmed, gone)
            SELECT ${mapped('project', 'projects.id')}, ?, title, dataJson, createdAt, updatedAt, 0, 0
            FROM projects WHERE scope = ?`,
      values: [to, to, from],
    },
    {
      sql: `INSERT OR IGNORE INTO inProjects (project, photo, rating, label, flag, editsJson, addedAt, updatedAt)
            SELECT ${mapped('project', 'i.project')}, ${mapped('photo', 'i.photo')}, i.rating, i.label,
              i.flag, i.editsJson, i.addedAt, i.updatedAt
            FROM inProjects i JOIN photos ON photos.id = i.photo AND photos.scope = ?
            JOIN projects ON projects.id = i.project AND projects.scope = ?`,
      values: [to, to, from, from],
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, at)
            SELECT ${NEW_ID}, ?, 'project', id, coalesce(createdAt, 0) FROM projects WHERE scope = ?
            AND id IN (SELECT value FROM facts WHERE scope = ? AND name LIKE 'take.project/%')`,
      values: [to, to, to],
    },
    change('link', '1'),
    change('phone-marks', 'coalesce(i.rating, i.label, i.flag) IS NOT NULL'),
    change('phone-edits', 'i.editsJson IS NOT NULL'),
    {
      sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
            SELECT ${NEW_ID}, ?, kind, ${mapped('project', 'project')}, ${mapped('photo', 'photo')},
              dataJson, at
            FROM changes WHERE scope = ? AND kind IN ('version', 'look')`,
      values: [to, to, to, from],
    },
    forget,
  ]
}

/**
 * Takes another library over into the open one, in one step. One that began without a server
 * keeps its IDs if the open library is still empty. In every other case, photos and projects get
 * new IDs, and what the phone knows of them is sent again.
 */
export async function takeOver(lib: Library, from: string): Promise<void> {
  if (from === lib.scope) return
  const allowed = (await otherLibraries(lib)).some(({ scope }) => scope === from)
  if (!allowed) throw new Error('This library cannot be taken over.')
  const own = await lib.one<{ n: number }>(
    'SELECT count(*) AS n FROM photos WHERE scope = ?',
    lib.scope
  )
  await lib.write(from === '' && !own?.n ? moveSteps(from, lib.scope) : copySteps(from, lib.scope))
  lib.held.clear()
  lib.noteAll()
}
