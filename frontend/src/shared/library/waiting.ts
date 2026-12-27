import type { Library } from './library'
import { editsOf, marksOf, type LinkRow, type MarkValues } from './photos'

/** Changes of photos of the phone that the server does not have yet. */

export type Waiting = Partial<MarkValues> & { edits?: Record<string, unknown> | null }

export const MARKS = ['rating', 'label', 'flag'] as const
export type MarkName = (typeof MARKS)[number]
export type MarkTimes = Partial<Record<MarkName, number>>

/** The content of a waiting change of marks or edits. Broken text counts as none. */
export function dataOf<T extends object>(json: string | null): Partial<T> {
  try {
    return (JSON.parse(json ?? '{}') ?? {}) as Partial<T>
  } catch {
    return {}
  }
}

/**
 * When each mark was set that waits. Those that are missing have arrived already. Without a list,
 * all of them were set with the change.
 */
export const timesOf = ({ dataJson, at }: { dataJson: string | null; at: number }): MarkTimes =>
  dataOf<{ times: MarkTimes }>(dataJson).times ??
  Object.fromEntries(MARKS.map((name) => [name, at]))

/**
 * What counts until the change has arrived, by `project/photo`. Also for photos that the phone
 * believes the server does not have: if the answer to an upload was lost, the server already
 * lists the photo, and without this its edits would seem to be gone until the next backup.
 */
export async function waitingMarks(lib: Library, project?: string): Promise<Map<string, Waiting>> {
  const rows = await lib.allRows<LinkRow & { kind: string; dataJson: string | null; at: number }>(
    `SELECT changes.kind, changes.dataJson, changes.at, link.* FROM changes
     JOIN photos ON photos.id = changes.photo AND photos.scope = changes.scope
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
        : { ...known, ...onlySet(withTimes(row, timesOf(row))) }
    )
  }
  return waiting
}

const withTimes = (link: LinkRow, times: MarkTimes): LinkRow => ({
  ...link,
  ...Object.fromEntries(MARKS.filter((name) => !(name in times)).map((name) => [name, null])),
})

/** Only what somebody has said on the phone. The rest stays as the server has it. */
export function onlySet(link: Pick<LinkRow, 'rating' | 'label' | 'flag'>): Partial<MarkValues> {
  const { rating, color_label, picked, rejected } = marksOf(link)
  return {
    ...(link.rating !== null && { rating }),
    ...(link.label !== null && { color_label }),
    ...(link.flag !== null && { picked, rejected }),
  }
}
