import type { Entry, KeptChanges } from '../saving/outbox'
import type { Library } from './library'
import { NEW_ID, parts, type Step } from './rows'

/**
 * What waits in the outbox, in the table `changes`: one row for each photo, project and kind.
 * The app follows when a photo gets another ID, and spares photos with such a row when it frees
 * space.
 */

const ENTRIES_AT_ONCE = 300

type EntryRow = {
  kind: Entry['kind']
  project: string
  photo: string
  dataJson: string
  at: number
}

const keyOf = ({ kind, projectId, assetId }: Entry) => `${kind}/${projectId}/${assetId}`

const removal = (lib: Library, { kind, projectId, assetId }: Entry): Step => ({
  sql: 'DELETE FROM changes WHERE scope = ? AND kind = ? AND project = ? AND photo = ?',
  values: [lib.scope, kind, projectId, assetId],
})

function steps(lib: Library, entry: Entry): Step[] {
  const { kind, projectId, assetId, at, restored: _, ...data } = entry
  return [
    removal(lib, entry),
    {
      // If the app has just changed the ID of a photo, the event about it brings the entry again.
      sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
            SELECT ${NEW_ID}, ?, ?, ?, ?, ?, ?
            WHERE ? OR EXISTS (SELECT 1 FROM photos WHERE scope = ? AND id = ?)`,
      values: [
        lib.scope,
        kind,
        projectId,
        assetId,
        JSON.stringify(data),
        at,
        !lib.seen.has(assetId),
        lib.scope,
        assetId,
      ],
    },
  ]
}

const entryOf = ({ kind, project, photo, dataJson, at }: EntryRow) =>
  ({ ...JSON.parse(dataJson), kind, projectId: project, assetId: photo, at }) as Entry

/** The store of the outbox while this library is open. */
export const keptChanges = (lib: Library): KeptChanges => ({
  async open(fromBrowser) {
    const rows = await lib.allRows<EntryRow>(
      `SELECT kind, project, photo, dataJson, at FROM changes
       WHERE scope = ? AND kind IN ('edits', 'marks') ORDER BY at, id`,
      lib.scope
    )
    // Two photos that became one can have two rows. The later one counts.
    const kept = new Map(rows.map(entryOf).map((entry) => [keyOf(entry), entry]))
    const newer = fromBrowser
      .map((entry) => ({ ...entry, assetId: lib.idOf(entry.assetId) }))
      .filter((entry) => (kept.get(keyOf(entry))?.at ?? -1) < entry.at)
    await lib.write(newer.flatMap((entry) => steps(lib, entry)))
    for (const entry of newer) kept.set(keyOf(entry), entry)
    return [...kept.values()]
  },
  async save(changed, removed) {
    for (const part of parts(removed, ENTRIES_AT_ONCE))
      await lib.write(part.map((entry) => removal(lib, entry)))
    for (const part of parts(changed, ENTRIES_AT_ONCE))
      await lib.write(part.flatMap((entry) => steps(lib, entry)))
  },
})
