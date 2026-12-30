import { changeOf, together, type Entry, type KeptChanges } from '../saving/outbox'
import type { Library } from './library'
import { NEW_ID, marks, parts, type Step } from './rows'
import { asOnPhone } from './turning'
import { dataOf } from './waiting'
import { mergeOne } from './writes'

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

const removal = (lib: Library, { kind, projectId, assetId }: Entry, ids = [assetId]): Step => ({
  // With IN, SQLite can otherwise scan every waiting change in the account.
  sql: `DELETE FROM changes INDEXED BY changesOfPhoto
        WHERE scope = ? AND kind = ? AND project = ? AND photo IN (${marks(ids)})`,
  values: [lib.scope, kind, projectId, ...ids],
})

type RowToWrite = { entry: Entry; data: string }

/** The outbox holds one revision per project, kind and photo. Replace it in one transaction. */
function steps(lib: Library, rows: RowToWrite[], removing: boolean): Step[] {
  const first = rows[0].entry
  const ids = rows.map(({ entry }) => entry.assetId)
  const result = [removal(lib, first, ids)]
  if (removing) return result

  // Four values per row and four shared ones, below SQLite's limit of 999 on Android 8.
  for (const part of parts(rows, 150)) {
    result.push({
      // A photo already seen on this phone may have changed ID during the upload.
      // In that case the event for the new ID brings the change again.
      sql: `INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
            WITH incoming (photo, data, at, unseen) AS (VALUES ${part.map(() => '(?,?,?,?)').join(',')})
            SELECT ${NEW_ID}, ?, ?, ?, photo, data, at FROM incoming
            WHERE unseen OR EXISTS (SELECT 1 FROM photos WHERE scope = ? AND id = incoming.photo)`,
      values: [
        ...part.flatMap(({ entry, data }) => [
          entry.assetId,
          data,
          entry.at,
          !lib.seen.has(entry.assetId),
        ]),
        lib.scope,
        first.kind,
        first.projectId,
        lib.scope,
      ],
    })
  }
  return result
}

// Bound the recipe text in flight as well as the number of rows. A single larger mask travels alone.
const DATA_CHARS = 256 * 1024

function dataJson({
  kind: _kind,
  projectId: _project,
  assetId: _id,
  at: _at,
  restored: _restored,
  ...data
}: Entry) {
  return JSON.stringify(data)
}

function* batches(lib: Library, entries: Entry[], removing = false) {
  const groups = new Map<string, RowToWrite[]>()
  let count = 0
  let chars = 0
  const flush = () => {
    const batch = Array.from(groups.values()).flatMap((rows) => steps(lib, rows, removing))
    groups.clear()
    count = 0
    chars = 0
    return batch
  }
  for (const entry of entries) {
    const data = removing ? '' : dataJson(entry)
    if (count && chars + data.length > DATA_CHARS) yield flush()
    const key = `${entry.kind}/${entry.projectId}`
    const rows = groups.get(key)
    if (rows) rows.push({ entry, data })
    else groups.set(key, [{ entry, data }])
    count++
    chars += data.length
    if (count === ENTRIES_AT_ONCE || chars >= DATA_CHARS) yield flush()
  }
  if (count) yield flush()
}

const entryOf = ({ kind, project, photo, dataJson, at }: EntryRow) =>
  ({ ...JSON.parse(dataJson), kind, projectId: project, assetId: photo, at }) as Entry

const rowsOfOutbox = (lib: Library) =>
  lib.allRows<EntryRow>(
    `SELECT kind, project, photo, dataJson, at FROM changes
     WHERE scope = ? AND kind IN ('edits', 'marks') ORDER BY at, id`,
    lib.scope
  )

export const waitingEntries = async (lib: Library) => (await rowsOfOutbox(lib)).map(entryOf)

/**
 * Before the phone goes on without the server: what waits for it becomes a change of the photo on
 * the phone. So the phone shows it, and whatever the user says later about the photo replaces it.
 * Changes of photos that only the server has stay as they are. `before` waited when the server was
 * asked for its state, which may be from before they arrived.
 */
export async function keepOutboxHere(lib: Library, before: readonly Entry[] = []) {
  const entries = new Map(
    [...before, ...(await waitingEntries(lib))].map((one) => [keyOf(one), one])
  )
  const here = await lib.rowsOf<{ id: string }>(
    [...new Set([...entries.values()].map(({ assetId }) => assetId))],
    "SELECT id FROM photos WHERE scope = ? AND state = 'here' AND id IN (IN)",
    lib.scope
  )
  const photos = new Set(here.map(({ id }) => id))
  for (const entry of [...entries.values()].sort((a, b) => a.at - b.at)) {
    if (!photos.has(entry.assetId)) continue
    const change = changeOf(entry)
    const { edits, marks } = change
    if (edits)
      change.edits = {
        ...edits,
        base: asOnPhone(edits.base, edits.turn),
        now: asOnPhone(edits.now, edits.turn),
        turn: 0,
      }
    const waits = () =>
      lib.one<{ id: string; dataJson: string | null }>(
        'SELECT id, dataJson FROM changes WHERE scope = ? AND kind = ? AND project = ? AND photo = ?',
        lib.scope,
        `phone-${entry.kind}`,
        entry.projectId,
        entry.assetId
      )
    const earlier = await waits()
    if ((await mergeOne(lib, change, '', !entry.base)).result !== 'saved') continue
    const now = earlier ? undefined : await waits()
    await lib.write([
      ...(now && entry.base
        ? [
            {
              sql: 'UPDATE changes SET dataJson = ? WHERE scope = ? AND id = ?',
              values: [
                JSON.stringify({
                  ...dataOf<object>(now.dataJson),
                  base: change.edits?.base ?? marks?.base ?? null,
                }),
                lib.scope,
                now.id,
              ],
            },
          ]
        : []),
      removal(lib, entry),
    ])
  }
}

/** The store of the outbox while this library is open. */
export const keptChanges = (lib: Library): KeptChanges => ({
  async open(fromBrowser) {
    const rows = await rowsOfOutbox(lib)
    const kept = new Map<string, Entry>()
    const different = new Set<string>()
    const add = (entry: Entry, isNew: boolean) => {
      const key = keyOf(entry)
      const other = kept.get(key)
      kept.set(key, other ? together(other, entry) : entry)
      if (other || isNew) different.add(key)
    }
    // Two photos that became one can have two rows.
    for (const row of rows) add(entryOf(row), false)
    for (const entry of fromBrowser) add({ ...entry, assetId: lib.idOf(entry.assetId) }, true)
    // Take over the entire browser copy atomically, including duplicate rows from merged photos.
    const replacements = Array.from(different, (key) => kept.get(key)!)
    await lib.write([...batches(lib, replacements)].flat())
    return [...kept.values()]
  },
  async save(changed, removed) {
    for (const batch of batches(lib, removed, true)) await lib.write(batch)
    for (const batch of batches(lib, changed)) await lib.write(batch)
  },
})
