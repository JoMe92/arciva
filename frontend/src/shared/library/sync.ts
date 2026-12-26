import type { AssetDetail } from '../api/assets'
import { requireBase } from '../api/base'
import type { MergedPhoto, PhotoChange, ServerMarks } from '../api/deviceChanges'
import type { ProjectApiResponse } from '../api/projects'
import { askServer } from '../api/send'
import { t } from '../i18n'
import type { Library } from './library'
import { adjustmentsOf, linkOf, type LinkRow } from './photos'
import { goneStep, projectOf } from './projects'
import { parts, type Step } from './rows'
import { adopt } from './writes'

/**
 * Sends what waits in the library, as soon as the server has the original: projects, photos in
 * projects, stars, flags, labels and edits, versions, looks.
 *
 * Nothing is dropped here. What the server does not take stays, with the reason in `lib.held`.
 */

/** Why a change waits. */
export type WaitingFor =
  /** The original, which the backup sends. */
  | 'upload'
  /** Its project was deleted on the server. */
  | 'project-gone'
  /** Somebody has taken the photo out of the project on the server. */
  | 'not-in-project'
  /** The server has the photo in its trash, or it was deleted there for good. */
  | 'trashed'
  | 'deleted'
  /** The file is gone from the gallery, and the server never got it. */
  | 'gone'
  /** The server does not accept it. */
  | 'refused'
  /** It is sent with the next connection. */
  | 'connection'

export type SyncEvent =
  | { type: 'saved'; projectId: string; assetIds: string[] }
  /** Another device had changed them as well. The edits that lost are among their versions. */
  | { type: 'merged'; projectId: string; assetIds: string[] }

type Change = {
  id: string
  kind: string
  project: string
  photo: string
  dataJson: string | null
  at: number
}
type Kept = { base?: ServerMarks | Record<string, unknown> | null; drop?: boolean }

const AT_ONCE = 200
const LINKS_AT_ONCE = 500
/** What a photo is like when it arrives. */
const UNTOUCHED: ServerMarks = { rating: 0, color_label: 'None', flag: 'none' }

const listeners = new Set<(event: SyncEvent) => void>()
export const onSync = (listener: (event: SyncEvent) => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
const tell = (event: SyncEvent) => listeners.forEach((listener) => listener(event))

const ask = (path: string, method = 'GET', body?: unknown) =>
  askServer(requireBase(path), {
    method,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

/** The server has a problem, or nobody is logged in. Everything waits for the next time. */
class NotNow extends Error {}

/** False if this content is not accepted, so that it makes no sense to send it again. */
function accepted(answer: Response): boolean {
  if (answer.ok) return true
  if (answer.status >= 500 || [401, 408, 425, 429].includes(answer.status))
    throw new NotNow(`${answer.status}`)
  return false
}

const keptOf = ({ dataJson }: Change): Kept => {
  try {
    return (JSON.parse(dataJson ?? '{}') ?? {}) as Kept
  } catch {
    return {}
  }
}

/** Removes what was sent. What was changed meanwhile stays, and is based on what was sent. */
const settled = (lib: Library, change: Change, base?: unknown): Step[] => [
  {
    sql: 'DELETE FROM changes WHERE scope = ? AND id = ? AND at = ?',
    values: [lib.scope, change.id, change.at],
  },
  ...(base === undefined
    ? []
    : [
        {
          sql: 'UPDATE changes SET dataJson = ? WHERE scope = ? AND id = ?',
          values: [JSON.stringify({ base }), lib.scope, change.id],
        },
      ]),
]

/** The backup makes the project of a rule, so nobody may have told the library that it is there. */
const READY = `FROM changes
  JOIN photos ON photos.id = changes.photo AND photos.scope = changes.scope AND photos.onServer = 1
  JOIN projects ON projects.id = changes.project AND projects.gone = 0 AND (projects.confirmed = 1
    OR NOT EXISTS (SELECT 1 FROM changes c WHERE c.kind = 'project' AND c.project = projects.id))
  WHERE changes.scope = ?`

const heldKey = ({ project, photo }: Pick<Change, 'project' | 'photo'>) => `${project}/${photo}`

class Sending {
  /** The ID that counts on the server, where the one here does not. */
  private readonly ids = new Map<string, string>()

  constructor(private readonly lib: Library) {}

  /** With the login of the page, which may be that of another account after a logout. */
  private ask = (...request: Parameters<typeof ask>) => {
    if (this.lib.closed) throw new NotNow('The library is closed')
    return ask(...request)
  }

  private idOf = (photo: string) => this.ids.get(photo) ?? photo

  private waiting = async (kinds: string) =>
    (
      await this.lib.allRows<Change>(
        `SELECT changes.* ${READY} AND changes.kind IN (${kinds}) ORDER BY changes.at, changes.id`,
        this.lib.scope
      )
    ).filter((change) => !this.lib.held.has(heldKey(change)))

  async all() {
    await this.projects()
    await adopt(this.lib)
    await this.links()
    await this.marksAndEdits()
    await this.versions()
    await this.looks()
  }

  private async projects() {
    const { lib } = this
    const changes = await lib.allRows<Change>(
      "SELECT * FROM changes WHERE scope = ? AND kind = 'project' ORDER BY at, id",
      lib.scope
    )
    for (const change of changes) {
      const row = await projectOf(lib, change.project)
      if (!row || row.gone || lib.held.has(change.project)) continue
      const { client = null, note = null, tags = [], archived } = JSON.parse(row.dataJson ?? '{}')
      const wanted = { title: row.title ?? '', client, note, tags }
      const made = await this.ask('/v1/projects', 'POST', { id: row.id, ...wanted })
      if (!accepted(made)) {
        lib.held.set(row.id, 'refused')
        continue
      }
      const there = (await made.json()) as ProjectApiResponse
      const differs =
        there.title !== wanted.title ||
        there.client !== client ||
        there.note !== note ||
        JSON.stringify(there.tags ?? []) !== JSON.stringify(tags) ||
        Boolean(there.archived) !== Boolean(archived)
      // The server had it already, and answers with what it was.
      if (differs)
        accepted(
          await this.ask(`/v1/projects/${row.id}`, 'PATCH', {
            ...wanted,
            archived: Boolean(archived),
          })
        )
      await lib.write([
        {
          sql: 'UPDATE projects SET confirmed = 1 WHERE scope = ? AND id = ?',
          values: [lib.scope, row.id],
        },
        ...settled(lib, change),
      ])
    }
  }

  private async links() {
    const byProject = new Map<string, Change[]>()
    for (const change of await this.waiting("'link'"))
      byProject.set(change.project, [...(byProject.get(change.project) ?? []), change])
    for (const [project, changes] of byProject)
      for (const part of parts(changes, LINKS_AT_ONCE)) await this.link(project, part)
  }

  private async link(project: string, changes: Change[], again = true): Promise<void> {
    const answer = await this.ask(`/v1/projects/${project}/assets:link`, 'POST', {
      asset_ids: changes.map(({ photo }) => this.idOf(photo)),
    })
    if (accepted(answer)) {
      await this.lib.write(changes.flatMap((change) => settled(this.lib, change)))
      this.lib.note(changes.map(({ photo }) => photo))
      return
    }
    if (await this.isProjectGone(project)) return
    if (changes.length > 1) {
      // One unknown photo refuses all of them.
      for (const change of changes) await this.link(project, [change])
      return
    }
    if (again && (await this.lookFor(changes[0]))) await this.link(project, changes, false)
  }

  private async isProjectGone(project: string): Promise<boolean> {
    const answer = await this.ask(`/v1/projects/${project}`)
    if (accepted(answer)) return false
    if (answer.status !== 404) return false
    // The backup may not have made it yet.
    if (!(await projectOf(this.lib, project))?.confirmed) return false
    await this.lib.write([goneStep(this.lib, project)])
    return true
  }

  /**
   * The server does not know the photo in this project. Its checksum says why: the photo has
   * another ID now, or somebody has deleted it. Returns whether another attempt makes sense.
   */
  private async lookFor(change: Change): Promise<boolean> {
    const { lib } = this
    const hold = (reason: WaitingFor) => void lib.held.set(heldKey(change), reason)
    const row = await lib.one<{ sha256: string | null }>(
      'SELECT sha256 FROM photos WHERE scope = ? AND id = ?',
      lib.scope,
      change.photo
    )
    if (!row?.sha256) {
      hold('not-in-project')
      return false
    }
    const answer = await this.ask('/v1/uploads/check', 'POST', { checksums: [row.sha256] })
    if (!accepted(answer)) {
      hold('refused')
      return false
    }
    type Checked = { state: string; asset_id?: string | null }
    const [{ state, asset_id }] = ((await answer.json()) as { files: Checked[] }).files
    if (state === 'present') {
      if (asset_id && asset_id !== this.idOf(change.photo)) {
        this.ids.set(change.photo, asset_id)
        return true
      }
      if (!(await this.isProjectGone(change.project))) hold('not-in-project')
      return false
    }
    // Then the backup has to bring the file (again), or the user decides on "This phone".
    await lib.write([
      {
        sql: `UPDATE photos SET onServer = 0, state = CASE WHEN state = 'here' THEN ? ELSE state END
              WHERE scope = ? AND id = ?`,
        values: [
          state === 'trashed' || state === 'deleted' ? state : 'here',
          lib.scope,
          change.photo,
        ],
      },
    ])
    lib.note([change.photo])
    return false
  }

  private async marksAndEdits() {
    const links = new Set((await this.waiting("'link'")).map(heldKey))
    const photos = new Map<string, Change[]>()
    for (const change of await this.waiting("'phone-marks', 'phone-edits'")) {
      const key = heldKey(change)
      // First the photo has to be in the project.
      if (!links.has(key)) photos.set(key, [...(photos.get(key) ?? []), change])
    }
    for (const part of parts([...photos.values()], AT_ONCE)) await this.merge(part)
  }

  /** The changes of each photo together, as the server takes each photo once. */
  private async merge(photos: Change[][], again = true): Promise<void> {
    const { lib } = this
    type Ready = { changes: Change[]; change: PhotoChange }
    const ready: Ready[] = []
    for (const changes of photos) {
      const change = await this.changeOf(changes)
      if (change) ready.push({ changes, change })
    }
    if (!ready.length) return
    const answer = await this.ask('/v1/device-changes', 'POST', {
      device: t('Phone'),
      sent_at: new Date().toISOString(),
      photos: ready.map(({ change }) => change),
    })
    if (!accepted(answer)) {
      if (ready.length > 1) for (const { changes } of ready) await this.merge([changes])
      else lib.held.set(heldKey(ready[0].changes[0]), 'refused')
      return
    }
    const results = (await answer.json()) as MergedPhoto[]
    const steps: Step[] = []
    const saved = new Map<string, string[]>()
    const versions = new Map<string, string[]>()
    const unknown: Change[][] = []
    ready.forEach(({ changes, change }, index) => {
      const { result, version } = results[index]
      if (result === 'gone') return void unknown.push(changes)
      if (result !== 'saved') return void lib.held.set(heldKey(changes[0]), 'refused')
      for (const one of changes) {
        const sent = one.kind === 'phone-marks' ? change.marks : change.edits
        // Without it, `clearNote` has said it.
        if (sent) steps.push(...settled(lib, one, sent.now))
      }
      const { project, photo } = changes[0]
      saved.set(project, [...(saved.get(project) ?? []), photo])
      if (version) versions.set(project, [...(versions.get(project) ?? []), photo])
    })
    for (const part of parts(steps)) await lib.write(part)
    saved.forEach((assetIds, projectId) => {
      lib.note(assetIds)
      tell({ type: 'saved', projectId, assetIds: assetIds.map(this.idOf) })
    })
    versions.forEach((assetIds, projectId) =>
      tell({ type: 'merged', projectId, assetIds: assetIds.map(this.idOf) })
    )
    const found: Change[][] = []
    for (const changes of unknown)
      if (again && (await this.lookFor(changes[0]))) found.push(changes)
      else if (!again) lib.held.set(heldKey(changes[0]), 'not-in-project')
    if (found.length) await this.merge(found, false)
  }

  private async changeOf(changes: Change[]): Promise<PhotoChange | null> {
    const { lib } = this
    const { project, photo } = changes[0]
    const link = await linkOf(lib, project, photo)
    const change: PhotoChange = { project_id: project, asset_id: this.idOf(photo) }
    // Two rows that became one photo can have the same kind twice.
    const last = (kind: string) => changes.filter((one) => one.kind === kind).at(-1)
    const marks = last('phone-marks')
    if (marks)
      change.marks = {
        changed_at: new Date(marks.at).toISOString(),
        base: { ...UNTOUCHED, ...(keptOf(marks).base as ServerMarks | undefined) },
        now: serverMarks(link),
      }
    const edits = last('phone-edits')
    if (edits) {
      const { base = null, drop } = keptOf(edits)
      const now = adjustmentsOf(link?.editsJson ?? null)
      if ((now || base) && !drop)
        change.edits = {
          changed_at: new Date(edits.at).toISOString(),
          base: base as Record<string, unknown> | null,
          now,
          turn: 0,
        }
      else await this.clearNote(edits)
    }
    return change.marks || change.edits ? change : null
  }

  /**
   * The upload has announced edits, and in the end there are none. The server has to hear of it,
   * but nothing may change there. So it gets the edits again that it has.
   */
  private async clearNote(change: Change): Promise<void> {
    const { lib } = this
    const photo = this.idOf(change.photo)
    const answer = await this.ask(`/v1/assets/${photo}?project_id=${change.project}`)
    if (accepted(answer)) {
      const { metadata_state } = (await answer.json()) as AssetDetail
      const adjustments = metadata_state?.edits?.quick_fix ?? {}
      const path = `/v1/projects/${change.project}/assets/quick-fix:batch`
      accepted(await this.ask(path, 'POST', { items: [{ asset_id: photo, adjustments }] }))
    } else if (!keptOf(change).drop) {
      if (await this.lookFor(change)) await this.clearNote(change)
      return
    }
    await lib.write(settled(lib, change))
  }

  private async versions() {
    const { lib } = this
    const open = new Set((await this.waiting("'link', 'phone-marks', 'phone-edits'")).map(heldKey))
    for (const change of await this.waiting("'version'")) {
      if (open.has(heldKey(change))) continue
      const answer = await this.ask(
        `/v1/projects/${change.project}/assets/${this.idOf(change.photo)}/versions`,
        'PUT',
        JSON.parse(change.dataJson ?? '{}')
      )
      if (accepted(answer)) await lib.write(settled(lib, change))
      else if (answer.status !== 404) lib.held.set(change.id, 'refused')
      else if (await this.lookFor(change)) {
        const next = await this.ask(
          `/v1/projects/${change.project}/assets/${this.idOf(change.photo)}/versions`,
          'PUT',
          JSON.parse(change.dataJson ?? '{}')
        )
        if (accepted(next)) await lib.write(settled(lib, change))
      }
    }
  }

  private async looks() {
    const { lib } = this
    const changes = await lib.allRows<Change>(
      "SELECT * FROM changes WHERE scope = ? AND kind = 'look' ORDER BY at, id",
      lib.scope
    )
    for (const change of changes) {
      if (lib.held.has(change.id)) continue
      const answer = await this.ask('/v1/looks', 'PUT', JSON.parse(change.dataJson ?? '{}'))
      if (accepted(answer)) await lib.write(settled(lib, change))
      else lib.held.set(change.id, 'refused')
    }
  }
}

function serverMarks(link: LinkRow | undefined): ServerMarks {
  return {
    ...(link?.rating != null && { rating: link.rating }),
    ...(link?.label != null && { color_label: link.label as ServerMarks['color_label'] }),
    ...(link?.flag != null && { flag: link.flag as ServerMarks['flag'] }),
  }
}

const RETRY_MS = 60_000
/** Several changes often follow each other. */
const SOON_MS = 2_000
const running = new WeakMap<Library, Promise<boolean>>()
const again = new WeakSet<Library>()
let timer: ReturnType<typeof setTimeout> | undefined

/** Sends what can be sent now. Returns false if the server could not be reached. */
export function sync(lib: Library): Promise<boolean> {
  if (lib.alone || lib.closed) return Promise.resolve(true)
  const now = running.get(lib)
  if (now) {
    again.add(lib)
    return now
  }
  const work = (async () => {
    clearTimeout(timer)
    try {
      do {
        again.delete(lib)
        await new Sending(lib).all()
      } while (again.has(lib))
      return true
    } catch (error) {
      if (!(error instanceof NotNow)) console.warn('Changes of the phone could not be sent', error)
      if (!lib.closed) timer = setTimeout(() => void sync(lib), RETRY_MS)
      return false
    } finally {
      running.delete(lib)
    }
  })()
  running.set(lib, work)
  return work
}

/** Something may have changed that can be sent. */
export function syncSoon(lib: Library) {
  if (lib.alone || lib.closed) return
  clearTimeout(timer)
  timer = setTimeout(() => void sync(lib), SOON_MS)
}

/** No attempt is left, for example after a logout. */
export const stopSync = () => clearTimeout(timer)

export type WaitingChange = {
  photo: string
  project: string
  /** The name of the file and of the project, as far as they are known. */
  name: string | null
  title: string | null
  marks: boolean
  edits: boolean
  reason: WaitingFor
}

/** What waits, by photo and project, and why. The page "This phone" shows it. */
export async function waitingChanges(lib: Library): Promise<WaitingChange[]> {
  type Found = {
    photo: string
    project: string
    name: string | null
    title: string | null
    state: string
    onServer: number
    gone: number | null
    kinds: string
  }
  const rows = await lib.allRows<Found>(
    `SELECT changes.photo, changes.project, photos.name, projects.title, photos.state,
       photos.onServer, projects.gone, group_concat(changes.kind) AS kinds
     FROM changes JOIN photos ON photos.id = changes.photo AND photos.scope = changes.scope
     LEFT JOIN projects ON projects.id = changes.project AND projects.scope = changes.scope
     WHERE changes.scope = ? GROUP BY changes.photo, changes.project
     ORDER BY max(changes.at) DESC, changes.photo`,
    lib.scope
  )
  return rows.map(({ kinds, state, onServer, gone, ...rest }) => ({
    ...rest,
    marks: /marks/.test(kinds),
    edits: /edits|version/.test(kinds),
    reason:
      state === 'trashed' || state === 'deleted' || (state === 'gone' && !onServer)
        ? (state as WaitingFor)
        : gone
          ? 'project-gone'
          : ((lib.held.get(`${rest.project}/${rest.photo}`) as WaitingFor | undefined) ??
            (onServer ? 'connection' : 'upload')),
  }))
}
