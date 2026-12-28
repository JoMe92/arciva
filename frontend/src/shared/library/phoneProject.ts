import { t } from '../i18n'
import type { BackupRule } from '../backup'
import { newId } from '../newId'
import type { Library } from './library'
import { NEW_ID, type Step } from './rows'

/**
 * Stars and edits belong to a photo in a project. With a server, the user chooses one for a rule or
 * later. On a phone alone, the app makes one for all photos that would have none.
 */

/** Which project it is, in `facts`. */
export const PHONE_PROJECT = 'phone.project'
const ITS_ID = `(SELECT value FROM facts WHERE scope = '' AND name = '${PHONE_PROJECT}')`
const MARKED = 'coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL'

/** In a statement about `projects` without an account: the app has made it, and nobody has touched it. */
export const UNTOUCHED = `(coalesce(projects.id = ${ITS_ID}, 0) AND projects.updatedAt = projects.createdAt
  AND NOT EXISTS (SELECT 1 FROM inProjects i WHERE i.project = projects.id AND ${MARKED}))`

/** The app begins with the camera as long as there are no rules, see `Library.kt`. */
const FIRST = 'first'

/** The rules of a phone alone. Those without a project lead to the one of the app. */
export async function withPhoneProject(lib: Library, rules: BackupRule[]): Promise<BackupRule[]> {
  const all = rules.length ? rules : [{ id: FIRST } as BackupRule]
  const open = all.filter(({ project }) => !project).map(({ id }) => id)
  if (!open.length) return all
  const fact = await lib.one<{ value: string }>(`SELECT ${ITS_ID} AS value`)
  let project = fact?.value
  if (!project) {
    const photo = await lib.one(
      `SELECT 1 FROM photos WHERE scope = '' AND state = 'here' AND rule IN (${open.map(() => '?')})
       LIMIT 1`,
      ...open
    )
    // Nothing would be in it, such as before the app may see the photos.
    if (!photo) return rules
    project = newId()
    await lib.write([
      {
        sql: `INSERT OR IGNORE INTO facts (scope, name, value) VALUES ('', '${PHONE_PROJECT}', ?)`,
        values: [project],
      },
    ])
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
  {
    sql: `INSERT INTO changes (id, scope, kind, project, at)
          SELECT ${NEW_ID}, '', 'project', id, coalesce(createdAt, 0) FROM projects
          WHERE scope = '' AND id = ${ITS_ID} AND NOT EXISTS
            (SELECT 1 FROM changes c WHERE c.scope = '' AND c.kind = 'project' AND c.project = projects.id
             AND c.dataJson IS NULL)`,
  },
]
