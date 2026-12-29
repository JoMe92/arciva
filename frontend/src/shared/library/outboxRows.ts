import { changeOf, together, type Entry, type KeptChanges } from '../saving/outbox'
import type { Library } from './library'
import { NEW_ID, parts, type Step } from './rows'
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
    await lib.write([...different].flatMap((key) => steps(lib, kept.get(key)!)))
    return [...kept.values()]
  },
  async save(changed, removed) {
    for (const part of parts(removed, ENTRIES_AT_ONCE))
      await lib.write(part.map((entry) => removal(lib, entry)))
    for (const part of parts(changed, ENTRIES_AT_ONCE))
      await lib.write(part.flatMap((entry) => steps(lib, entry)))
  },
})
