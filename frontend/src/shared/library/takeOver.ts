import { callNative } from '../native'
import { sharedSteps } from './bringHere'
import { copyLeft, forgetDeleted, isLeftOut } from './leftOut'
import type { Library } from './library'
import { PHONE_PROJECT, settlePhoneProject, UNTOUCHED } from './phoneProject'
import { COUNTS, FIELDS } from './projects'
import { findLost, loginMark, NEW_ID, type Step, type Value } from './rows'
import { MARKS, type MarkName } from './waiting'
import { adopt } from './writes'

/**
 * The libraries of other servers and accounts on this phone. Each stays as it is, and nobody sees
 * its rows. The user can take one over into the library that is open.
 *
 * Several people can use one phone, and move to the same new server. An account has another ID
 * there, so each library remembers a mark of the email it was used with. Nobody hears of a library
 * of another email, unless they name it.
 */

export type OtherLibrary = {
  scope: string
  /** Empty for the library that began without a server. */
  server: string
  photos: number
  /** Photos with stars or edits. */
  changed: number
}

/** Remembers in the open library when another one was copied, by the scope of that one. */
export const COPIED = 'copied.at/'
/** And which project became which. */
export const COPIED_PROJECT = 'copied.project/'

/** The rules of the phone have not followed its library yet. */
const RULES = 'copied.rules'

/** Whose library the phone shows without an account, since that one has logged out. */
const OWNER = 'owner'

/** Whose library it is, in `facts`. Without it, nobody hears of the library. */
const LOGIN = 'login'

export const noteLogin = async (lib: Library, email: string) => {
  if (lib.alone) return
  await lib.write([
    {
      sql: 'INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, ?)',
      values: [lib.scope, LOGIN, await loginMark(email)],
    },
  ])
}

const serverOf = (scope: string) => scope.slice(0, scope.lastIndexOf(' ') + 1).trim()

/** A library of the phone that no account has left there. */
const OF_NOBODY = `NOT EXISTS (SELECT 1 FROM facts WHERE scope = '' AND name IN ('${LOGIN}', '${OWNER}'))`

/**
 * Libraries that may be offered: those of the same login on other servers, and that of the phone
 * itself. Everything else belongs to somebody else, who should not even be named. With `email`,
 * only those of this other login, as the user knows it.
 */
export async function otherLibraries(lib: Library, email?: string): Promise<OtherLibrary[]> {
  // Without this, the account would find photos in the gallery that were removed, and send them.
  if (!lib.alone)
    await findLost().catch((error) => console.warn('Removed photos are not known', error))
  const mark = email === undefined ? null : await loginMark(email)
  const rows = await lib.allRows<{ scope: string; photos: number; changed: number }>(
    `SELECT scope, count(*) AS photos, sum(EXISTS (SELECT 1 FROM inProjects i
       WHERE i.photo = photos.id AND coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL))
       AS changed
     FROM photos WHERE scope <> ? AND (${mark === null ? `(scope = '' AND ${OF_NOBODY}) OR` : ''} scope IN
       (SELECT scope FROM facts WHERE name = '${LOGIN}' AND value =
         coalesce(?, (SELECT value FROM facts WHERE scope = ? AND name = '${LOGIN}'))))
     GROUP BY scope ORDER BY scope`,
    lib.scope,
    mark,
    lib.scope
  )
  const others = rows
    .map((row) => ({ ...row, server: serverOf(row.scope) }))
    .filter(({ server }) => server !== serverOf(lib.scope))
  const copied = await copiedAt(lib)
  const offered: OtherLibrary[] = []
  for (const other of others) {
    // Without a server, photos alone are nothing that somebody has made. An earlier version could
    // write them there by mistake, just after the user had left a server.
    const at = copied.get(other.scope) ?? (other.scope === '' ? 0 : undefined)
    if (at === undefined || (await hasNews(lib, other.scope, at))) offered.push(other)
  }
  return offered
}

/**
 * When each library was copied into the open one. A second time would make all of its projects
 * twice, so it is only offered again if it has something that is newer.
 */
async function copiedAt(lib: Library): Promise<Map<string, number>> {
  const rows = await lib.allRows<{ name: string; value: string }>(
    `SELECT name, value FROM facts WHERE scope = ? AND name LIKE '${COPIED}%' ORDER BY name`,
    lib.scope
  )
  return new Map(rows.map(({ name, value }) => [name.slice(COPIED.length), Number(value)]))
}

/**
 * Photos alone are no news, as the open library finds them in the gallery as well. Their time also
 * comes from the clock of the phone or of a camera app, and can be in the future. One that the user
 * has removed without a server is news: the account would find it in the gallery and send it.
 */
async function hasNews(lib: Library, from: string, since: number): Promise<boolean> {
  const row = await lib.one<{ news: number }>(
    `SELECT EXISTS (SELECT 1 FROM projects WHERE scope = ? AND gone = 0
         AND coalesce(updatedAt, createdAt) > ?
         AND NOT (scope = '' AND ${UNTOUCHED}))
       OR EXISTS (SELECT 1 FROM changes WHERE scope = ? AND at > ?)
       OR EXISTS (SELECT 1 FROM inProjects i JOIN photos ON photos.id = i.photo
                  JOIN projects ON projects.id = i.project AND ${COUNTS}
                  WHERE photos.scope = ? AND coalesce(i.updatedAt, i.addedAt) > ?
                  AND NOT (photos.scope = '' AND ${UNTOUCHED}))
       OR EXISTS (SELECT 1 FROM photos WHERE scope = ? AND scope = '' AND state = 'removed') AS news`,
    ...[1, 2, 3].flatMap(() => [from, since]),
    from
  )
  return Boolean(row?.news)
}

/** The rows of the statement name the old and the new ID of a photo or project. */
const mapped = (kind: 'photo' | 'project', id: string) =>
  `(SELECT value FROM facts WHERE scope = ? AND name = 'take.${kind}/' || ${id})`

/** What nobody has to send any more, as the library belonged to nobody before. */
export function moveSteps(from: string, to: string): Step[] {
  return [
    ...['photos', 'projects', 'changes'].map((table) => ({
      sql: `UPDATE ${table} SET scope = ? WHERE scope = ?`,
      values: [to, from],
    })),
    { sql: 'UPDATE OR IGNORE facts SET scope = ? WHERE scope = ?', values: [to, from] },
  ]
}

/** What was said later about projects of an earlier copy, such as a new title. */
function renameSteps(from: string, to: string, since: number): Step[] {
  const source = (column: string) =>
    `(SELECT old.${column} FROM projects old JOIN facts f ON f.scope = ?
        AND f.name = 'take.project/' || old.id AND f.value = projects.id WHERE old.scope = ?)`
  const isNewer = `projects.scope = ? AND ${source('updatedAt')} > max(?, coalesce(projects.updatedAt, 0))`
  const which = [to, to, from, since]
  const changed = JSON.stringify({ changed: FIELDS })
  return [
    {
      sql: `UPDATE changes SET dataJson = ? WHERE scope = ? AND kind = 'project'
            AND dataJson IS NOT NULL AND project IN (SELECT id FROM projects WHERE ${isNewer})`,
      values: [changed, to, ...which],
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, dataJson, at)
            SELECT ${NEW_ID}, scope, 'project', id, ?, ${source('updatedAt')} FROM projects
            WHERE ${isNewer} AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = projects.scope
              AND c.kind = 'project' AND c.project = projects.id)`,
      values: [changed, to, from, ...which],
    },
    {
      sql: `UPDATE projects SET title = ${source('title')}, dataJson = ${source('dataJson')},
              updatedAt = ${source('updatedAt')} WHERE ${isNewer}`,
      values: [to, from, to, from, to, from, ...which],
    },
  ]
}

const SET = [...MARKS, 'editsJson'] as const
/** Of the row `k` here and the new one `n`. */
const IS_LATER = 'coalesce(k.updatedAt, -1) < coalesce(n.updatedAt, 0)'
/** What the row here gets from the new one: what was said later there, or never here. */
const comes = (name: (typeof SET)[number]) =>
  `(n.${name} IS NOT NULL AND n.${name} IS NOT k.${name} AND (k.${name} IS NULL OR ${IS_LATER}))`

type Part = { sql: string; values: Value[] }

/**
 * The photos `n` in projects of the other library, with the IDs of this one, and what is here
 * already as `k`. What the user has taken out of a project here stays out of it.
 */
const pairs = (from: string, to: string, since: number): Part => ({
  sql: `(SELECT * FROM (SELECT ${mapped('project', 'i.project')} AS project,
             ${mapped('photo', 'i.photo')} AS photo, i.project AS oldProject, i.photo AS oldPhoto,
             i.rating, i.label, i.flag, i.editsJson, i.addedAt, i.updatedAt
           FROM inProjects i JOIN photos ON photos.id = i.photo AND photos.scope = ?
           JOIN projects ON projects.id = i.project AND projects.scope = ? AND ${COUNTS}
           WHERE coalesce(i.updatedAt, i.addedAt, 0) > ?) m
         WHERE NOT ${isLeftOut('m.project', 'm.photo')}) n
        LEFT JOIN inProjects k ON k.project = n.project AND k.photo = n.photo`,
  values: [to, to, from, from, since, to],
})

/** `{"times":{"rating":1,"flag":2}}`, see `timesOf` in waiting.ts. `at` is null for what is not in it. */
const timesJson = (at: (name: MarkName) => string) =>
  `'{"times":{' || substr(${MARKS.map((name) => `coalesce(',"${name}":' || ${at(name)}, '')`).join(' || ')}, 2) || '}'`

/**
 * When the other library was told a mark. SQLite of Android 8 cannot read JSON, but a cast reads the
 * digits at the start of a text. Without a waiting change, only the row has a time.
 */
function saidAt(name: MarkName, from: string): Part {
  const json = "coalesce(c.dataJson, '')"
  const times = `substr(${json}, instr(${json}, '"times":{'))`
  const own = `substr(${times}, 1, instr(${times}, '}'))`
  const key = `"${name}":`
  return {
    sql: `max(1, coalesce((SELECT max(CASE WHEN instr(${json}, '"times":{') = 0 THEN c.at
              WHEN instr(${own}, '${key}') = 0 THEN NULL
              ELSE CAST(substr(${own}, instr(${own}, '${key}') + ${key.length}) AS INTEGER) END)
            FROM changes c WHERE c.scope = ? AND c.kind = 'phone-marks'
            AND c.project = n.oldProject AND c.photo = n.oldPhoto), n.updatedAt, n.addedAt, 1))`,
    values: [from],
  }
}

/**
 * Before the copy: what comes from the other library has to be sent, with the time of that one. So
 * it replaces nothing on a server that somebody has said later. What waits here keeps its own time.
 */
function noteSteps(from: string, to: string, since: number): Step[] {
  const all = pairs(from, to, since)
  const said = MARKS.map((name) => ({ name, ...saidAt(name, from) }))
  return [
    {
      // Without a list, the change would also name what comes now, and with its own time.
      sql: `UPDATE changes SET dataJson = coalesce((SELECT ${timesJson((name) => `CASE WHEN k.${name} IS NULL THEN NULL ELSE changes.at END`)}
              FROM inProjects k WHERE k.project = changes.project AND k.photo = changes.photo),
              '{"times":{}') || CASE WHEN length(dataJson) > 2 THEN ',' || substr(dataJson, 2) ELSE '}' END
            WHERE scope = ? AND kind = 'phone-marks' AND instr(coalesce(dataJson, ''), '"times":{') = 0`,
      values: [to],
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
            SELECT ${NEW_ID}, ?, 'phone-marks', project, photo, ${timesJson((name) => name)} || '}',
              max(${MARKS.map((name) => `coalesce(${name}, 0)`).join(', ')})
            FROM (SELECT n.project, n.photo, ${said.map(({ name, sql }) => `CASE WHEN ${comes(name)} THEN ${sql} END AS ${name}`).join(', ')}
              FROM ${all.sql})
            WHERE coalesce(${MARKS.join(', ')}) IS NOT NULL`,
      values: [to, ...said.flatMap(({ values }) => values), ...all.values],
    },
    {
      sql: `DELETE FROM changes WHERE scope = ? AND kind = 'phone-edits' AND project || '/' || photo IN
              (SELECT n.project || '/' || n.photo FROM ${all.sql} WHERE ${comes('editsJson')})`,
      values: [to, ...all.values],
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
            SELECT ${NEW_ID}, ?, 'phone-edits', n.project, n.photo, max(coalesce(
              (SELECT max(c.at) FROM changes c WHERE c.scope = ? AND c.kind = 'phone-edits'
                 AND c.project = n.oldProject AND c.photo = n.oldPhoto), n.updatedAt, n.addedAt, 1))
            FROM ${all.sql} WHERE ${comes('editsJson')} GROUP BY n.project, n.photo`,
      values: [to, from, ...all.values],
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
            SELECT ${NEW_ID}, ?, 'link', n.project, n.photo, max(coalesce(n.updatedAt, n.addedAt, 0))
            FROM ${all.sql} WHERE k.photo IS NULL AND NOT EXISTS (SELECT 1 FROM changes c
              WHERE c.scope = ? AND c.kind = 'link' AND c.project = n.project AND c.photo = n.photo)
            GROUP BY n.project, n.photo`,
      values: [to, ...all.values, to],
    },
  ]
}

/** `editsJson` always has this form, see `jsonOf` in writes.ts. */
const EDITS = '{"quick_fix":'

/** Before the copy: edits here that are older than others of the same photo there. */
const keepReplaced = (from: string, to: string, now: number, name: string): Step => ({
  sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
        SELECT ${NEW_ID}, ?, 'version', k.project, k.photo,
          ? || substr(k.editsJson, ${EDITS.length + 1}), ?
        FROM inProjects i JOIN photos ON photos.id = i.photo AND photos.scope = ?
        JOIN projects ON projects.id = i.project AND ${COUNTS}
        JOIN inProjects k ON k.project = ${mapped('project', 'i.project')}
          AND k.photo = ${mapped('photo', 'i.photo')}
        WHERE i.editsJson IS NOT NULL AND i.editsJson <> k.editsJson
          AND k.editsJson LIKE '${EDITS}%' AND coalesce(k.updatedAt, -1) < coalesce(i.updatedAt, 0)`,
  values: [to, `{"name":${JSON.stringify(name)},"adjustments":`, now, from, to, to],
})

/** What the gallery says. The app may have read another date in the file of only one of two rows. */
const galleryDate = (row: 'old' | 'new') => `coalesce(${row}.fileDate, ${row}.taken)`

/** The other row, which gets this file, may not have its date yet. The app reads it once more. */
const READ_AGAIN = `CASE WHEN photo IN (SELECT id FROM photos WHERE fileDate IS NOT NULL)
  THEN 0 ELSE dated END`

/** The photos of a project that come along, also if the server has deleted it. */
const PHOTOS = `FROM inProjects i WHERE i.project = projects.id AND ${COUNTS}`

/**
 * Copies with new IDs. The other library keeps its rows, and stays locked. `since` is the time of
 * an earlier copy: its projects are used again, and only what is newer is copied and sent. Edits
 * that are replaced stay as a version with the name `keepAs`, if there is one.
 */
export function copySteps(
  from: string,
  to: string,
  since: number,
  now: number,
  keepAs?: string
): Step[] {
  const keepFact = (name: string, value: string): Step => ({
    sql: 'INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, ?)',
    values: [to, name, value],
  })
  const forget: Step = {
    sql: "DELETE FROM facts WHERE scope = ? AND name LIKE 'take.%'",
    values: [to],
  }
  const all = pairs(from, to, since)
  return [
    forget,
    {
      // The gallery may have been looked at already. Then the same photo has a row here.
      sql: `INSERT INTO facts (scope, name, value)
            SELECT ?, 'take.photo/' || old.id, coalesce(
              (SELECT new.id FROM photos new WHERE new.scope = ? AND new.sha256 = old.sha256),
              (SELECT new.id FROM photos new WHERE new.scope = ? AND new.state = 'here'
                 AND ${galleryDate('new')} = ${galleryDate('old')} AND new.name = old.name AND new.size = old.size
                 AND (new.sha256 IS NULL OR old.sha256 IS NULL)),
              ${NEW_ID})
            FROM photos old WHERE old.scope = ?`,
      values: [to, to, to, from],
    },
    {
      sql: `INSERT INTO facts (scope, name, value)
            SELECT ?, 'take.project/' || old.id, coalesce(
              (SELECT f.value FROM facts f JOIN projects p ON p.id = f.value AND p.scope = f.scope
               WHERE f.scope = ? AND f.name = '${COPIED_PROJECT}' || old.id AND p.gone = 0),
              ${NEW_ID}) FROM projects old WHERE old.scope = ?`,
      values: [to, to, from],
    },
    {
      // What another server says about its trash does not count here.
      sql: `INSERT OR IGNORE INTO photos (id, scope, state, sha256, name, type, size, width, height,
              taken, added, album, kind, rule, replacedBy, onServer, fileDate)
            SELECT ${mapped('photo', 'photos.id')}, ?,
              CASE WHEN state IN ('trashed', 'deleted') THEN 'here' ELSE state END, sha256, name,
              type, size, width, height, taken, added, album, kind, rule,
              CASE WHEN replacedBy IS NULL THEN NULL ELSE ${mapped('photo', 'replacedBy')} END, 0, fileDate
            FROM photos WHERE scope = ?`,
      values: [to, to, to, from],
    },
    {
      // The gallery may have brought them here again.
      sql: `UPDATE photos SET state = 'removed' WHERE scope = ? AND state = 'here' AND onServer = 0
            AND id IN (SELECT f.value FROM facts f JOIN photos old ON f.name = 'take.photo/' || old.id
              WHERE f.scope = ? AND old.scope = ? AND old.state = 'removed')`,
      values: [to, to, from],
    },
    {
      // Copy the other library's places unless we have already seen what is there.
      sql: `INSERT INTO places (photo, volume, mediaId, folder, name, size, taken, version, dated)
            SELECT ${mapped('photo', 'photo')}, volume, mediaId, folder, name, size, taken, version, ${READ_AGAIN}
            FROM places WHERE photo IN (SELECT id FROM photos WHERE scope = ?)
              AND NOT EXISTS (SELECT 1 FROM places here JOIN photos p ON p.id = here.photo
                WHERE here.volume = places.volume AND here.mediaId = places.mediaId AND p.scope = ?)`,
      values: [to, from, to],
    },
    copyLeft(from, to, mapped),
    ...renameSteps(from, to, since),
    {
      // One that the server has deleted only comes back for photos that have no other project.
      // `adopt` gives the changes of all others to that one, and then nobody needs it any more.
      sql: `INSERT OR IGNORE INTO projects (id, scope, title, dataJson, createdAt, updatedAt, confirmed, gone)
            SELECT ${mapped('project', 'projects.id')}, ?, title, dataJson, createdAt, updatedAt, 0,
              gone = 1 AND NOT EXISTS (SELECT 1 ${PHOTOS} AND NOT EXISTS (SELECT 1 FROM inProjects o
                JOIN projects p ON p.id = o.project AND p.gone = 0 WHERE o.photo = i.photo))
            FROM projects WHERE scope = ? AND (gone = 0 OR EXISTS (SELECT 1 ${PHOTOS}))`,
      values: [to, to, from],
    },
    ...(keepAs ? [keepReplaced(from, to, now, keepAs)] : []),
    ...noteSteps(from, to, since),
    {
      // The same photo in the same project: what was said later counts. What was never set on one side
      // comes from the other, as the app itself puts photos into projects.
      sql: `INSERT OR REPLACE INTO inProjects (project, photo, rating, label, flag, editsJson, addedAt, updatedAt)
            SELECT n.project, n.photo, ${SET.map((name) => `CASE WHEN ${comes(name)} THEN n.${name} ELSE k.${name} END`).join(', ')},
              coalesce(k.addedAt, n.addedAt),
              CASE WHEN ${IS_LATER} THEN n.updatedAt ELSE k.updatedAt END
            FROM ${all.sql} WHERE ${IS_LATER} OR ${SET.map(comes).join(' OR ')}`,
      values: all.values,
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, at)
            SELECT ${NEW_ID}, ?, 'project', id, coalesce(createdAt, 0) FROM projects WHERE scope = ? AND gone = 0
            AND id IN (SELECT value FROM facts WHERE scope = ? AND name LIKE 'take.project/%')
            AND id NOT IN (SELECT value FROM facts WHERE scope = ? AND name LIKE '${COPIED_PROJECT}%')`,
      values: [to, to, to, to],
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
            SELECT ${NEW_ID}, ?, kind, project, photo, dataJson, at FROM
              (SELECT kind, ${mapped('project', 'project')} AS project,
                 ${mapped('photo', 'photo')} AS photo, dataJson, at
               FROM changes WHERE scope = ? AND kind IN ('version', 'look') AND at > ?) m
            WHERE m.photo IS NULL OR NOT ${isLeftOut('m.project', 'm.photo')}`,
      values: [to, to, to, from, since, to],
    },
    {
      sql: `INSERT OR REPLACE INTO facts (scope, name, value)
            SELECT scope, '${COPIED_PROJECT}' || substr(name, ${'take.project/'.length + 1}), value
            FROM facts WHERE scope = ? AND name LIKE 'take.project/%'`,
      values: [to],
    },
    keepFact(COPIED + from, String(now)),
    forget,
  ]
}

/**
 * Takes another library over into the open one, in one step. One that began without a server
 * keeps its IDs if the open library is still empty. In every other case, photos and projects get
 * new IDs, and what the phone knows of them is sent again. `email` as for `otherLibraries`.
 */
export async function takeOver(lib: Library, from: string, email?: string): Promise<void> {
  if (from === lib.scope) return
  const allowed = (await otherLibraries(lib, email)).some(({ scope }) => scope === from)
  if (!allowed) throw new Error('This library cannot be taken over.')
  await bringOver(lib, from)
}

/** After a logout, the phone has shown the library of this account. The login needs no question. */
export async function takeBack(lib: Library): Promise<void> {
  const owner = await lib.one<{ value: string }>(
    "SELECT value FROM facts WHERE scope = '' AND name = ?",
    OWNER
  )
  if (lib.alone || owner?.value !== lib.scope) return
  const now = Date.now()
  await lib.write([
    ...settlePhoneProject(),
    ...sameSteps(lib.scope),
    ...moveSteps('', lib.scope),
    ...sharedSteps(lib.scope),
    {
      // Removed after the logout. The server has it, so it is there, as the server would say itself.
      sql: "UPDATE photos SET state = 'here' WHERE scope = ? AND state = 'removed' AND onServer = 1",
      values: [lib.scope],
    },
    ...joinSteps(lib.scope),
    ...putAway(lib.scope, now),
  ])
  lib.held.clear()
  lib.noteAll()
}

/**
 * The account can have rows already, if an earlier attempt has failed and the gallery was looked at
 * since then. They are about the same files, but nobody has said anything about them. So the
 * photos of the phone keep their IDs, and the other rows go. This finds both, and `joinSteps`
 * makes them one. Should the server know a photo by another ID, the backup asks it by the checksum.
 */
const sameSteps = (to: string): Step[] => [
  { sql: "DELETE FROM facts WHERE scope = ? AND name LIKE 'take.%'", values: [to] },
  {
    sql: `INSERT INTO facts (scope, name, value) SELECT ?, 'take.photo/' || id, same FROM
            (SELECT new.id, coalesce(
              (SELECT old.id FROM photos old WHERE old.scope = '' AND old.sha256 = new.sha256),
              (SELECT old.id FROM photos old WHERE old.scope = '' AND old.state = 'here'
                 AND ${galleryDate('old')} = ${galleryDate('new')} AND old.name = new.name AND old.size = new.size
                 AND (new.sha256 IS NULL OR old.sha256 IS NULL))) AS same
             FROM photos new WHERE new.scope = ?)
          WHERE same IS NOT NULL`,
    values: [to, to],
  },
  // What the phone knows of its rules and of its gallery is from later.
  {
    sql: `DELETE FROM facts WHERE scope = ? AND name IN ('rules', 'app.gallerySeen')
          AND EXISTS (SELECT 1 FROM facts f WHERE f.scope = '' AND f.name = facts.name)`,
    values: [to],
  },
]

function joinSteps(scope: string): Step[] {
  const twice = `(SELECT substr(name, ${'take.photo/'.length + 1}) FROM facts
    WHERE scope = ? AND name LIKE 'take.photo/%')`
  const kept = mapped('photo', 'photo')
  return [
    {
      sql: `UPDATE places SET photo = ${kept}, dated = ${READ_AGAIN} WHERE photo IN ${twice}`,
      values: [scope, scope],
    },
    {
      sql: `INSERT OR IGNORE INTO inProjects (project, photo, rating, label, flag, editsJson, addedAt, updatedAt)
            SELECT project, ${kept}, rating, label, flag, editsJson, addedAt, updatedAt
            FROM inProjects WHERE photo IN ${twice}`,
      values: [scope, scope],
    },
    { sql: `DELETE FROM inProjects WHERE photo IN ${twice}`, values: [scope] },
    {
      // The outbox names photos as the server does, and it does not have all of them by this ID.
      sql: `UPDATE changes SET photo = ${kept} WHERE scope = ? AND photo IN ${twice}
            AND (kind NOT IN ('marks', 'edits') OR EXISTS (SELECT 1 FROM photos
              WHERE photos.id = ${kept} AND photos.onServer = 1))`,
      values: [scope, scope, scope, scope],
    },
    {
      sql: `UPDATE photos SET replacedBy = ${mapped('photo', 'replacedBy')}
            WHERE scope = ? AND replacedBy IN ${twice}`,
      values: [scope, scope, scope],
    },
    { sql: `DELETE FROM photos WHERE scope = ? AND id IN ${twice}`, values: [scope, scope] },
    { sql: "DELETE FROM facts WHERE scope = ? AND name LIKE 'take.%'", values: [scope] },
  ]
}

async function bringOver(lib: Library, from: string): Promise<void> {
  const own = await lib.one<{ n: number }>(
    'SELECT count(*) AS n FROM photos WHERE scope = ?',
    lib.scope
  )
  const since = (await copiedAt(lib)).get(from) ?? -1
  const now = Date.now()
  const steps =
    !own?.n && from === '' ? moveSteps(from, lib.scope) : copySteps(from, lib.scope, since, now)
  await lib.write(
    from === '' ? [...settlePhoneProject(), ...steps, ...putAway(lib.scope, now)] : steps
  )
  await adopt(lib)
  lib.held.clear()
  lib.noteAll()
}

/** Rows that no login shows any more. They can only be removed together with those of the account. */
export const putAwayName = (scope: string, now?: number) => `${scope}/phone-${now ?? ''}`

/** Nobody else hears of the library that this account has left to the phone. */
export const sealSteps = (scope: string): Step[] => [
  {
    sql: "INSERT OR REPLACE INTO facts (scope, name, value) VALUES ('', ?, ?)",
    values: [OWNER, scope],
  },
]

/** Whether nobody has made anything in the library of the phone, and it is no account's either. */
export async function ownsNothing(lib: Library): Promise<boolean> {
  const free = await lib.one(`SELECT 1 WHERE ${OF_NOBODY}`)
  return Boolean(free) && !(await hasNews(lib, '', 0))
}

/**
 * The library of the phone belongs to the account from now on. So nothing of it may be left where
 * the phone looks without an account, or where the next account is asked about it. Its rows stay
 * under a name that no login has. With a new library of the phone, everything is new again.
 */
const putAway = (to: string, now: number): Step[] => [
  {
    // What this account has decided about other libraries before it left this one to the phone.
    sql: `INSERT OR IGNORE INTO facts (scope, name, value) SELECT ?, name, value FROM facts
          WHERE scope = '' AND (name LIKE 'copied.%' OR name LIKE 'library.%' OR name = '${PHONE_PROJECT}')`,
    values: [to],
  },
  forgetDeleted(to),
  ...moveSteps('', putAwayName(to, now)),
  { sql: "DELETE FROM facts WHERE scope = ''", values: [] },
  { sql: 'DELETE FROM facts WHERE scope = ? AND name IN (?, ?)', values: [to, COPIED, OWNER] },
  {
    sql: "INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, '1')",
    values: [to, RULES],
  },
]

/**
 * The rules of the phone follow its library, with the projects as they are called now. They wait
 * there until the user turns the backup on. If the app ends before, the next start does it.
 */
export async function bringRules(lib: Library): Promise<void> {
  const waits = await lib.one('SELECT 1 FROM facts WHERE scope = ? AND name = ?', lib.scope, RULES)
  if (!waits) return
  const rows = await lib.allRows<{ old: string; id: string }>(
    `SELECT id AS old, id FROM projects WHERE scope = ?
     UNION ALL SELECT substr(name, ${COPIED_PROJECT.length + 1}), value FROM facts
       WHERE scope = ? AND name LIKE '${COPIED_PROJECT}%'`,
    lib.scope,
    lib.scope
  )
  const projects = Object.fromEntries(rows.map(({ old, id }) => [old, id]))
  const own = await lib.one<{ value: string }>(
    'SELECT value FROM facts WHERE scope = ? AND name = ?',
    lib.scope,
    PHONE_PROJECT
  )
  const made = own && projects[own.value]
  const row = made
    ? await lib.one<{ title: string }>('SELECT title FROM projects WHERE id = ?', made)
    : undefined
  await callNative('ArcivaBackup', 'takePhoneRules', {
    projects,
    ...(row ? { project: made, title: row.title } : {}),
  })
  await lib.write([
    { sql: 'DELETE FROM facts WHERE scope = ? AND name = ?', values: [lib.scope, RULES] },
  ])
}
