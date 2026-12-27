import type { Library } from './library'
import { marks as places, NEW_ID, parts, type Step } from './rows'
import { adopt, takenSteps } from './writes'

/**
 * Photos whose file another app has changed. The new content is a photo of its own, and what the
 * user did with the old one waits here until the user says what happens with it.
 */

export type ReplacedPhoto = {
  /** The content that is gone. */
  id: string
  /** What the file is now. */
  next: string
  name: string | null
}

/** Several apps may have changed it, one after the other. */
const MAX_STEPS = 100

/** The old photo, and all photos that its file became. Never the photo itself. */
const LATER = `WITH RECURSIVE later(id, next, step) AS (
    SELECT id, replacedBy, 1 FROM photos WHERE scope = ? AND state = 'old' AND onServer = 0
      AND replacedBy IS NOT NULL
    UNION
    SELECT later.id, photos.replacedBy, later.step + 1 FROM later JOIN photos ON photos.id = later.next
      AND photos.state = 'old' AND photos.replacedBy IS NOT NULL AND photos.replacedBy <> later.id
    WHERE later.step < ${MAX_STEPS}
  )`

/**
 * What nobody has answered yet. Photos of a server are not here: it keeps the old content with its
 * edits, and nothing is lost.
 */
export const replacedPhotos = (lib: Library): Promise<ReplacedPhoto[]> =>
  lib.allRows<ReplacedPhoto>(
    `${LATER}
     SELECT old.id, new.id AS next, new.name FROM later JOIN photos old ON old.id = later.id
     JOIN photos new ON new.id = later.next AND new.scope = old.scope AND new.state <> 'old'
     WHERE old.scope = ? AND (
       EXISTS (SELECT 1 FROM changes WHERE changes.photo = old.id AND changes.scope = old.scope
               AND changes.kind <> 'link')
       OR EXISTS (SELECT 1 FROM inProjects i JOIN projects p ON p.id = i.project
                  WHERE i.photo = old.id AND p.scope = old.scope AND (p.gone = 0 OR
                    coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL)
                  AND (coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL
                       OR NOT EXISTS (SELECT 1 FROM inProjects n
                                      WHERE n.photo = new.id AND n.project = i.project))))
     ORDER BY new.taken DESC, old.id`,
    lib.scope,
    lib.scope
  )

const NAMES = ['rating', 'label', 'flag', 'editsJson'] as const

/** What the new photo has already counts, as it was said later. */
function overSteps(lib: Library, from: string, to: string, at: number): Step[] {
  const { scope } = lib
  const note = (kind: string, condition: string): Step => ({
    sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
          SELECT ${NEW_ID}, ?, '${kind}', i.project, ?, ? FROM inProjects i
          JOIN projects p ON p.id = i.project AND p.scope = ?
          WHERE i.photo = ? AND ${condition}
          AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = ? AND c.kind = '${kind}'
                          AND c.project = i.project AND c.photo = ?)`,
    values: [scope, to, at, scope, from, scope, to],
  })
  return [
    {
      // Before the rows are there, which would hide that they are new.
      sql: `INSERT INTO changes (id, scope, kind, project, photo, at)
            SELECT ${NEW_ID}, ?, 'link', i.project, ?, ? FROM inProjects i
            JOIN projects p ON p.id = i.project AND p.scope = ?
            WHERE i.photo = ? AND NOT EXISTS
              (SELECT 1 FROM inProjects n WHERE n.photo = ? AND n.project = i.project)
            AND NOT EXISTS (SELECT 1 FROM changes c WHERE c.scope = ? AND c.kind = 'link'
                            AND c.project = i.project AND c.photo = ?)`,
      values: [scope, to, at, scope, from, to, scope, to],
    },
    {
      sql: `INSERT OR IGNORE INTO inProjects (project, photo, addedAt, updatedAt)
            SELECT i.project, ?, i.addedAt, ? FROM inProjects i
            JOIN projects p ON p.id = i.project AND p.scope = ? WHERE i.photo = ?`,
      values: [to, at, scope, from],
    },
    {
      sql: `UPDATE inProjects SET updatedAt = ?, ${NAMES.map(
        (name) => `${name} = coalesce(${name}, (SELECT o.${name} FROM inProjects o
          WHERE o.project = inProjects.project AND o.photo = ?))`
      ).join(', ')}
            WHERE photo IN (SELECT id FROM photos WHERE scope = ? AND id = ?)
            AND project IN (SELECT o.project FROM inProjects o WHERE o.photo = ?)`,
      values: [at, ...NAMES.map(() => from), scope, to, from],
    },
    note('phone-marks', 'coalesce(i.rating, i.label, i.flag) IS NOT NULL'),
    note('phone-edits', 'i.editsJson IS NOT NULL'),
    {
      sql: `UPDATE changes SET photo = ? WHERE scope = ? AND kind = 'version' AND photo = ?`,
      values: [to, scope, from],
    },
  ]
}

/** One after the other: several old contents can have become the same photo. */
const takeOver = (lib: Library, photo: string, next: string, at: number) =>
  lib.inTurn(async () => {
    const projects = await lib.allRows<{ project: string }>(
      `SELECT i.project FROM inProjects i JOIN projects p ON p.id = i.project AND p.scope = ?
       WHERE i.photo = ? ORDER BY i.project`,
      lib.scope,
      photo
    )
    const steps: Step[] = []
    for (const { project } of projects)
      steps.push(...(await takenSteps(lib, { project, photo }, { project, photo: next }, at)))
    await lib.write([...steps, ...overSteps(lib, photo, next, at), ...forgetSteps(lib, [photo])])
  })

/** The rows of the old content, which nobody asks for any more. */
function forgetSteps(lib: Library, part: readonly string[]): Step[] {
  const mine = `(SELECT id FROM photos WHERE scope = ? AND state = 'old' AND id IN (${places(part)}))`
  const values = [lib.scope, ...part]
  return [
    // A photo from before it goes on with what came after it.
    {
      sql: `UPDATE photos SET replacedBy = (SELECT p.replacedBy FROM photos p WHERE p.id = photos.replacedBy)
            WHERE scope = ? AND replacedBy IN ${mine}`,
      values: [lib.scope, ...values],
    },
    {
      sql: `DELETE FROM changes WHERE scope = ? AND photo IN ${mine}`,
      values: [lib.scope, ...values],
    },
    { sql: `DELETE FROM inProjects WHERE photo IN ${mine}`, values },
    { sql: `DELETE FROM places WHERE photo IN ${mine}`, values },
    {
      sql: `DELETE FROM photos WHERE scope = ? AND state = 'old' AND id IN (${places(part)})`,
      values,
    },
  ]
}

/**
 * The answer of the user: with `take`, stars, edits and projects of the old photos go to the new
 * ones, otherwise they are dropped. The gallery stays as it is.
 */
export async function settleReplaced(
  lib: Library,
  ids: readonly string[],
  take: boolean
): Promise<void> {
  const wanted = new Set(ids)
  const found = (await replacedPhotos(lib)).filter(({ id }) => wanted.has(id))
  const at = Date.now()
  if (take) for (const { id, next } of found) await takeOver(lib, id, next, at)
  else
    for (const part of parts(found))
      await lib.write(
        forgetSteps(
          lib,
          part.map(({ id }) => id)
        )
      )
  // Their rows are gone for good. Whoever still asks for them must not wait for a new ID.
  found.forEach(({ id }) => lib.seen.delete(id))
  lib.held.clear()
  await adopt(lib)
  lib.note(found.flatMap(({ id, next }) => [id, next]))
}
