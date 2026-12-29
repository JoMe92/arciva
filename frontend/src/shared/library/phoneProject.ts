import { t } from '../i18n'
import type { BackupRule, BackupStatus } from '../backup'
import { newId } from '../newId'
import { wasThere } from './bringHere'
import { isDeleted, leftOut } from './leftOut'
import type { Library } from './library'
import { NEW_ID, parts, type Step } from './rows'

/**
 * Stars and edits belong to a photo in a project. With a server, the user chooses one for a rule or
 * later. On a phone alone, the app makes one for all photos that would have none.
 */

/** Which project it is, in `facts`. */
export const PHONE_PROJECT = 'phone.project'
export const ITS_ID = `(SELECT value FROM facts WHERE scope = '' AND name = '${PHONE_PROJECT}')`
const MARKED = 'coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL'

/**
 * In a statement about `projects` without an account: the app has made it, and nobody has touched it.
 * A photo that the user has put there, also with a card, only shows in `changes`.
 */
export const UNTOUCHED = `(coalesce(projects.id = ${ITS_ID}, 0) AND projects.updatedAt = projects.createdAt
  AND NOT ${wasThere('project')}
  AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = '' AND c.project = projects.id)
  AND NOT EXISTS (SELECT 1 FROM inProjects i WHERE i.project = projects.id AND ${MARKED}))`

/** The app begins with the camera as long as there are no rules, see `Library.kt`. */
const FIRST = 'first'

type Copies = NonNullable<BackupStatus['copies']>

/**
 * This project was made here, so the server has to hear all of it, and only once. Whoever has put a
 * photo there by hand has left a change that says less.
 */
const sendWhole = (which: string, values: Step['values'], at: string, atValues: Step['values']) => {
  const its = `scope = '' AND id = ${which} AND confirmed = 0 AND NOT ${wasThere('project')}`
  return [
    {
      sql: `UPDATE changes SET dataJson = NULL WHERE scope = '' AND kind = 'project'
            AND project IN (SELECT id FROM projects WHERE ${its})`,
      values,
    },
    {
      sql: `INSERT INTO changes (id, scope, kind, project, at)
            SELECT ${NEW_ID}, '', 'project', id, ${at} FROM projects WHERE ${its} AND NOT EXISTS
              (SELECT 1 FROM changes c WHERE c.scope = '' AND c.kind = 'project'
               AND c.project = projects.id)`,
      values: [...(atValues ?? []), ...(values ?? [])],
    },
  ] satisfies Step[]
}

/**
 * The user has asked for the import of a card into a project. So these photos count as put there by
 * hand, and stay in it if the library goes to an account, where no rule leads them there.
 */
export const keepCopies = (copies: Copies, now = Date.now()): Step[] =>
  copies
    .filter(({ project }) => project)
    .flatMap(({ id, project }) => [
      ...sendWhole('?', [project], '?', [now]),
      {
        sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
              SELECT ${NEW_ID}, '', 'link', i.project, i.photo, ? FROM inProjects i
              JOIN photos ON photos.id = i.photo AND photos.scope = '' AND photos.rule = ?
              WHERE i.project = ? AND NOT EXISTS
                (SELECT 1 FROM changes c WHERE c.scope = '' AND c.kind = 'link'
                 AND c.project = i.project AND c.photo = i.photo)`,
        values: [now, id, project],
      },
    ])

const idOf = async (lib: Library) =>
  (await lib.one<{ value: string | null }>(`SELECT ${ITS_ID} AS value`))?.value

async function choose(lib: Library): Promise<string> {
  await lib.write([
    {
      sql: `INSERT OR IGNORE INTO facts (scope, name, value) VALUES ('', '${PHONE_PROJECT}', ?)`,
      values: [newId()],
    },
  ])
  return (await idOf(lib))!
}

/** For photos without any project that no rule leads there, such as one of an album that is not chosen. */
export async function putIntoPhoneProject(lib: Library, ids: readonly string[]): Promise<void> {
  if (!lib.alone) return
  const project = (await idOf(lib)) ?? (await choose(lib))
  if (await isDeleted(lib, project)) return
  const out = leftOut(lib, project)
  const now = Date.now()
  await lib.write([
    {
      sql: `INSERT OR IGNORE INTO projects (id, scope, title, createdAt, updatedAt, confirmed, gone)
            VALUES (?, '', ?, ?, ?, 0, 0)`,
      values: [project, t('Phone photos'), now, now],
    },
    ...parts(ids).map((part) => ({
      sql: `INSERT OR IGNORE INTO inProjects (project, photo, addedAt, updatedAt)
            SELECT ?, id, ?, ? FROM photos WHERE scope = '' AND id IN (${part.map(() => '?')})
            AND id NOT IN (SELECT photo FROM inProjects) AND id NOT IN ${out.sql}`,
      values: [project, now, now, ...part, ...out.values],
    })),
  ])
  lib.held.clear()
  lib.note(ids)
}

/** The rules of a phone alone. Those without a project lead to the one of the app. */
export async function withPhoneProject(
  lib: Library,
  rules: BackupRule[],
  copies: Copies = []
): Promise<BackupRule[]> {
  const copied = copies as BackupRule[]
  const all = [...(rules.length ? rules : [{ id: FIRST } as BackupRule]), ...copied]
  const open = all.filter(({ project }) => !project).map(({ id }) => id)
  if (!open.length) return all
  let project = await idOf(lib)
  if (!project) {
    const photo = await lib.one(
      `SELECT 1 FROM photos WHERE scope = '' AND state = 'here' AND rule IN (${open.map(() => '?')})
       LIMIT 1`,
      ...open
    )
    // Nothing would be in it, such as before the app may see the photos.
    if (!photo) return [...rules, ...copied]
    project = await choose(lib)
  }
  const title = t('Phone photos')
  return all.map((rule) => (rule.project ? rule : { ...rule, project, title }))
}

/**
 * Before the library goes to an account. A project that nobody has touched would only be in the way
 * there. Any other one is sent like one that the user has made.
 */
export const settlePhoneProject = (): Step[] => [
  {
    sql: `DELETE FROM inProjects WHERE project IN
          (SELECT id FROM projects WHERE scope = '' AND ${UNTOUCHED})`,
  },
  { sql: `DELETE FROM projects WHERE scope = '' AND ${UNTOUCHED}` },
  {
    sql: `DELETE FROM facts WHERE scope = '' AND name = '${PHONE_PROJECT}'
          AND value NOT IN (SELECT id FROM projects WHERE scope = '')`,
  },
  ...sendWhole(ITS_ID, [], 'coalesce(createdAt, 0)', []),
]
