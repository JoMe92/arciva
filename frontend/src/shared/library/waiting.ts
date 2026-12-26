import type { Library } from './library'
import { editsOf, marksOf, type LinkRow, type MarkValues } from './photos'

/** Changes of photos of the phone that the server does not have yet, although it has the photo. */

export type Waiting = Partial<MarkValues> & { edits?: Record<string, unknown> | null }

/** What counts until the change has arrived, by `project/photo`. */
export async function waitingMarks(lib: Library, project?: string): Promise<Map<string, Waiting>> {
  const rows = await lib.allRows<LinkRow & { kind: string }>(
    `SELECT changes.kind, link.* FROM changes
     JOIN photos ON photos.id = changes.photo AND photos.onServer = 1 AND photos.scope = changes.scope
     JOIN inProjects link ON link.photo = changes.photo AND link.project = changes.project
     WHERE changes.scope = ? AND changes.kind IN ('phone-marks', 'phone-edits')
     ${project ? 'AND changes.project = ?' : ''} ORDER BY changes.id`,
    lib.scope,
    ...(project ? [project] : [])
  )
  const waiting = new Map<string, Waiting>()
  for (const row of rows) {
    const key = `${row.project}/${row.photo}`
    const known = waiting.get(key) ?? {}
    waiting.set(
      key,
      row.kind === 'phone-edits'
        ? { ...known, edits: editsOf(row.editsJson) }
        : { ...known, ...onlySet(row) }
    )
  }
  return waiting
}

/** Only what somebody has said on the phone. The rest stays as the server has it. */
export function onlySet(link: Pick<LinkRow, 'rating' | 'label' | 'flag'>): Partial<MarkValues> {
  const { rating, color_label, picked, rejected } = marksOf(link)
  return {
    ...(link.rating !== null && { rating }),
    ...(link.label !== null && { color_label }),
    ...(link.flag !== null && { picked, rejected }),
  }
}
