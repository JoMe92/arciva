import type { AssetDetail } from '../api/assets'
import { requireBase } from '../api/base'
import type { MergedPhoto, PhotoChange, ServerMarks } from '../api/deviceChanges'
import { losesEdits } from '../api/newEdits'
import { askKeepsNewEdits, isOldServerError } from '../api/oldServer'
import type { ProjectApiResponse } from '../api/projects'
import { askFeatures, askServer } from '../api/send'
import { sessionOf } from '../api/session'
import { t } from '../i18n'
import type { Library } from './library'
import { adjustmentsOf, linkOf, type LinkRow } from './photos'
import { FIELDS, fieldsOf, goneStep, isMine, projectOf, valuesOf } from './projects'
import { parts, type Step } from './rows'
import { dataOf, timesOf, type MarkName, type MarkTimes } from './waiting'
import { adopt, latest } from './writes'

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
  /** The user has removed it from Arciva. */
  | 'removed'
  /** The server does not accept it. */
  | 'refused'
  /** The server is older than the app, and would lose a part of the edits. */
  | 'server-old'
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
const CHECKSUMS_AT_ONCE = 1_000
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

const keptOf = ({ dataJson }: Change): Kept => dataOf<Kept>(dataJson)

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

/** What the server says about the file of a photo that it does not know in a project. */
type Whereabouts =
  /** It has another ID, which is in `ids` now. */
  | 'renamed'
  /** The server has it by this ID. */
  | 'there'
  /** It does not have it, or it was deleted there. */
  | 'away'
  /** Nobody knows the checksum. */
  | 'unknown'

const NAMES: Record<MarkName, keyof ServerMarks> = {
  rating: 'rating',
  label: 'color_label',
  flag: 'flag',
}

type Ready = {
  changes: Change[]
  change: PhotoChange
  /** Marks that were set before those in `change`, the oldest first. */
  earlier: NonNullable<PhotoChange['marks']>[]
  /** What the server knows of the marks afterwards. */
  marks: ServerMarks
  times: MarkTimes
}

/** Tried again with each attempt, which costs a single question for all of them. */
const PASSING: ReadonlySet<string> = new Set<WaitingFor>(['server-old', 'connection'])

const heldKey = ({ project, photo }: Pick<Change, 'project' | 'photo'>) => `${project}/${photo}`

class Sending {
  /** The ID that counts on the server, where the one here does not. */
  private readonly ids = new Map<string, string>()
  private readonly found = new Map<string, Promise<'there' | 'gone' | 'missing'>>()

  /** What the server has said about newer edits. One question is enough for an attempt. */
  private answer: Promise<WaitingFor | null> | undefined

  constructor(private readonly lib: Library) {}

  /** With the login of the page, which may be that of another account. */
  private ask = async (...request: Parameters<typeof ask>) => {
    const isMine = (await sessionOf(this.lib.account)) === 'mine'
    if (this.lib.closed || !isMine) throw new NotNow('Not the login of this library')
    return ask(...request)
  }

  /** Why these edits have to wait, although the photo is on the server. */
  private async waitsFor(edited: unknown): Promise<WaitingFor | null> {
    if (!losesEdits(edited)) return null
    return (this.answer ??= this.askForEdits())
  }

  private async askForEdits(): Promise<WaitingFor | null> {
    try {
      return (await askKeepsNewEdits(askFeatures)) ? null : 'server-old'
    } catch (error) {
      // Without a connection, nothing else can be sent either.
      if (!(error as { status?: number }).status) throw error
      return 'connection'
    }
  }

  /** Null if it was not sent, as an older server would lose a part. The others go on. */
  private save = async (...request: Parameters<typeof ask>) => {
    try {
      return await this.ask(...request)
    } catch (error) {
      if (isOldServerError(error)) return null
      throw error
    }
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
    const { held } = this.lib
    for (const [key, reason] of held) if (PASSING.has(reason)) held.delete(key)
    await this.projects()
    // Which projects are gone is only known for sure with the login of this library.
    if (await isMine(this.lib)) await adopt(this.lib)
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
      const fields = fieldsOf(change.dataJson)
      const { archived: _, ...all } = valuesOf(row, FIELDS)
      // Without a title, the library only knows that the server had it.
      const answer = all.title
        ? await this.ask('/v1/projects', 'POST', { id: row.id, ...all })
        : await this.ask(`/v1/projects/${row.id}`)
      if (!accepted(answer)) {
        if (!all.title && answer.status === 404)
          await lib.write([goneStep(lib, row.id), ...settled(lib, change)])
        else lib.held.set(row.id, 'refused')
        continue
      }
      // The server may have had it already, and answers with what it was. What the user has not
      // changed on this phone stays like that.
      const there = (await answer.json()) as ProjectApiResponse
      const wanted = valuesOf(row, fields)
      const other = fields.filter((name) => !isSame(there[name], wanted[name]))
      if (other.length) {
        const values = valuesOf(row, other)
        if (!accepted(await this.ask(`/v1/projects/${row.id}`, 'PATCH', values))) {
          lib.held.set(row.id, 'refused')
          continue
        }
      }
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

  private async link(project: string, changes: Change[]): Promise<void> {
    if (await this.linked(project, changes)) return
    if (await this.isProjectAway(project)) return
    // One unknown photo refuses all of them.
    const where = await this.lookFor(changes)
    const those = (...states: Whereabouts[]) =>
      changes.filter((change) => states.includes(where.get(change)!))
    await this.linkEach(project, those('renamed', 'there'))
    await this.linkEach(project, those('unknown'))
  }

  /** Finds those that the server refuses with few requests. */
  private async linkEach(project: string, changes: Change[]): Promise<void> {
    if (!changes.length || (await this.linked(project, changes))) return
    if (changes.length === 1) {
      this.hold(changes[0], 'not-in-project')
      return
    }
    for (const half of halves(changes)) await this.linkEach(project, half)
  }

  private async linked(project: string, changes: Change[]): Promise<boolean> {
    const answer = await this.ask(`/v1/projects/${project}/assets:link`, 'POST', {
      asset_ids: changes.map(({ photo }) => this.idOf(photo)),
    })
    if (!accepted(answer)) return false
    for (const part of parts(changes.flatMap((change) => settled(this.lib, change))))
      await this.lib.write(part)
    this.lib.note(changes.map(({ photo }) => photo))
    return true
  }

  private hold = (change: Change, reason: WaitingFor) =>
    void this.lib.held.set(heldKey(change), reason)

  /** Then it is not about the photos, and they wait without a reason of their own. */
  private async isProjectAway(project: string): Promise<boolean> {
    const known = this.found.get(project) ?? this.askForProject(project)
    this.found.set(project, known)
    return (await known) !== 'there'
  }

  private async askForProject(project: string) {
    const answer = await this.ask(`/v1/projects/${project}`)
    if (accepted(answer) || answer.status !== 404) return 'there'
    // The backup may not have made it yet.
    if (!(await projectOf(this.lib, project))?.confirmed) return 'missing'
    await this.lib.write([goneStep(this.lib, project)])
    // Another project of the photos can have their changes now, see `adopt`.
    again.add(this.lib)
    return 'gone'
  }

  /**
   * The server does not know these photos in their projects. Their checksums say why: a photo has
   * another ID now, or somebody has deleted it.
   */
  private async lookFor(changes: Change[]): Promise<Map<Change, Whereabouts>> {
    const { lib } = this
    const rows = await lib.rowsOf<{ id: string; sha256: string | null }>(
      [...new Set(changes.map(({ photo }) => photo))],
      'SELECT id, sha256 FROM photos WHERE scope = ? AND id IN (IN)',
      lib.scope
    )
    const checksums = new Map(rows.map(({ id, sha256 }) => [id, sha256]))
    const found = new Map<string, Whereabouts>()
    const away: { photo: string; state: string }[] = []
    const asked = rows.filter(({ sha256 }) => sha256)
    for (const part of parts(asked, CHECKSUMS_AT_ONCE)) {
      const answer = await this.ask('/v1/uploads/check', 'POST', {
        checksums: part.map(({ id }) => checksums.get(id)),
      })
      if (!accepted(answer)) continue
      type Checked = { state: string; asset_id?: string | null }
      const { files } = (await answer.json()) as { files: Checked[] }
      part.forEach(({ id }, index) => {
        const { state, asset_id } = files[index]
        if (state !== 'present') {
          found.set(id, 'away')
          away.push({ photo: id, state })
        } else if (asset_id && asset_id !== this.idOf(id)) {
          this.ids.set(id, asset_id)
          found.set(id, 'renamed')
        } else found.set(id, 'there')
      })
    }
    // Then the backup has to bring the file (again), or the user decides on "This phone".
    const steps = away.map(({ photo, state }) => ({
      sql: `UPDATE photos SET onServer = 0, state = CASE WHEN state = 'here' THEN ? ELSE state END
            WHERE scope = ? AND id = ?`,
      values: [state === 'trashed' || state === 'deleted' ? state : 'here', lib.scope, photo],
    }))
    for (const part of parts(steps)) await lib.write(part)
    if (away.length) lib.note(away.map(({ photo }) => photo))
    return new Map(changes.map((change) => [change, found.get(change.photo) ?? 'unknown']))
  }

  /** Those of the changes that another attempt can save. The others wait, with the reason. */
  private async worthAnother(changes: Change[]): Promise<Set<Change>> {
    const where = await this.lookFor(changes)
    const renamed = new Set<Change>()
    for (const change of changes) {
      const state = where.get(change)
      if (state === 'renamed') renamed.add(change)
      else if (state !== 'away' && !(await this.isProjectAway(change.project)))
        this.hold(change, 'not-in-project')
    }
    return renamed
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

  /**
   * The changes of each photo together. The server has one time for all marks of a photo, so marks
   * that were set at different times go one after the other, the oldest first.
   */
  private async merge(photos: Change[][], again = true): Promise<void> {
    const { lib } = this
    const ready: Ready[] = []
    for (const changes of photos) {
      const one = await this.changeOf(changes)
      if (one) ready.push(one)
    }
    if (!ready.length) return
    let answer: Response | null
    for (let round = 0; ; round++) {
      const earlier = ready.flatMap(({ change, earlier }) =>
        earlier[round] ? [{ ...change, edits: undefined, marks: earlier[round] }] : []
      )
      answer = await this.save('/v1/device-changes', 'POST', {
        device: t('Phone'),
        sent_at: new Date().toISOString(),
        photos: earlier.length ? earlier : ready.map(({ change }) => change),
      })
      if (!answer) {
        const edited = ready.filter(({ change }) => change.edits)
        for (const { changes } of edited.length ? edited : ready)
          this.hold(changes[0], 'server-old')
        // All marks are sent nevertheless.
        const marks = edited.length ? photos.map(marksIn).filter(({ length }) => length) : []
        return this.merge(marks, again)
      }
      if (!accepted(answer)) {
        if (ready.length === 1) this.hold(ready[0].changes[0], 'refused')
        else
          for (const half of halves(ready))
            await this.merge(
              half.map(({ changes }) => changes),
              again
            )
        return
      }
      if (!earlier.length) break
    }
    const results = (await answer.json()) as MergedPhoto[]
    const steps: Step[] = []
    const marked: Ready[] = []
    const saved = new Map<string, string[]>()
    const versions = new Map<string, string[]>()
    const unknown: Change[][] = []
    ready.forEach((one, index) => {
      const { changes, change } = one
      const { result, version } = results[index]
      if (result === 'gone') return void unknown.push(changes)
      if (result !== 'saved') return this.hold(changes[0], 'refused')
      if (change.marks) marked.push(one)
      // Without edits, `clearNote` has said it.
      if (change.edits)
        for (const row of changes)
          if (row.kind === 'phone-edits') steps.push(...settled(lib, row, change.edits.now))
      const { project, photo } = changes[0]
      saved.set(project, [...(saved.get(project) ?? []), photo])
      if (version) versions.set(project, [...(versions.get(project) ?? []), photo])
    })
    for (const part of parts(steps)) await lib.write(part)
    if (marked.length) await this.settleMarks(marked)
    saved.forEach((assetIds, projectId) => {
      lib.note(assetIds)
      tell({ type: 'saved', projectId, assetIds: assetIds.map(this.idOf) })
    })
    versions.forEach((assetIds, projectId) =>
      tell({ type: 'merged', projectId, assetIds: assetIds.map(this.idOf) })
    )
    if (!unknown.length) return
    if (!again) {
      for (const [change] of unknown) this.hold(change, 'not-in-project')
      return
    }
    const renamed = await this.worthAnother(unknown.map(([change]) => change))
    await this.merge(
      unknown.filter(([change]) => renamed.has(change)),
      false
    )
  }

  /** Marks that were set while the others were sent stay, with their own times. */
  private settleMarks = (sent: Ready[]) =>
    this.lib.inTurn(async () => {
      const { lib } = this
      const rows = sent.flatMap(({ changes, marks, times }) =>
        changes
          .filter(({ kind }) => kind === 'phone-marks')
          .map((change) => ({ change, marks, times }))
      )
      const present = new Map(
        (
          await lib.rowsOf<Change>(
            rows.map(({ change }) => change.id),
            'SELECT * FROM changes WHERE scope = ? AND id IN (IN)',
            lib.scope
          )
        ).map((row) => [row.id, row])
      )
      const steps = rows.flatMap(({ change, marks, times }): Step[] => {
        const now = present.get(change.id)
        if (!now) return []
        const later = Object.entries(timesOf(now)).filter(
          ([name, time]) => time > (times[name as MarkName] ?? 0)
        )
        if (now.at === change.at || !later.length) return settled(lib, { ...change, at: now.at })
        return [
          {
            sql: 'UPDATE changes SET dataJson = ? WHERE scope = ? AND id = ?',
            values: [
              JSON.stringify({ times: Object.fromEntries(later), base: marks }),
              lib.scope,
              change.id,
            ],
          },
        ]
      })
      for (const part of parts(steps)) await lib.write(part)
    })

  private async changeOf(changes: Change[]): Promise<Ready | null> {
    const { lib } = this
    const { project, photo } = changes[0]
    const link = await linkOf(lib, project, photo)
    const change: PhotoChange = { project_id: project, asset_id: this.idOf(photo) }
    // Two rows that became one photo can have the same kind twice.
    const marks = marksIn(changes)
    const times = marks.map(timesOf).reduce(latest, {})
    const base: ServerMarks = Object.assign(
      { ...UNTOUCHED },
      ...marks.map((one) => keptOf(one).base)
    )
    const all = serverMarks(link)
    const now: ServerMarks = {}
    const earlier: Ready['earlier'] = []
    for (const at of [...new Set(Object.values(times))].sort((a, b) => a - b)) {
      const names = (Object.keys(times) as MarkName[]).filter((name) => times[name] === at)
      const set: ServerMarks = Object.fromEntries(
        names.map((name) => [NAMES[name], all[NAMES[name]]]).filter(([, value]) => value != null)
      )
      Object.assign(now, set)
      earlier.push({ changed_at: new Date(at).toISOString(), base, now: set })
    }
    if (marks.length)
      change.marks = earlier.pop() ?? {
        changed_at: new Date(marks[0].at).toISOString(),
        base,
        now: {},
      }
    const edits = changes.filter(({ kind }) => kind === 'phone-edits').at(-1)
    if (edits) {
      const { base = null, drop } = keptOf(edits)
      const now = adjustmentsOf(link?.editsJson ?? null)
      const reason = drop ? null : await this.waitsFor(now)
      // Its marks are sent nevertheless.
      if (reason) this.hold(edits, reason)
      else if ((now || base) && !drop)
        change.edits = {
          changed_at: new Date(edits.at).toISOString(),
          base: base as Record<string, unknown> | null,
          now,
          turn: 0,
        }
      else await this.clearNote(edits)
    }
    if (!change.marks && !change.edits) return null
    return { changes, change, earlier, marks: { ...base, ...now }, times }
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
      const saved = await this.save(path, 'POST', { items: [{ asset_id: photo, adjustments }] })
      if (!saved) return this.hold(change, 'server-old')
      accepted(saved)
    } else if (!keptOf(change).drop) {
      if ((await this.worthAnother([change])).size) await this.clearNote(change)
      return
    }
    await lib.write(settled(lib, change))
  }

  private async versions() {
    const { lib } = this
    const open = new Set((await this.waiting("'link', 'phone-marks', 'phone-edits'")).map(heldKey))
    for (const change of await this.waiting("'version'")) {
      if (open.has(heldKey(change))) continue
      const reason = await this.waitsFor(dataOf(change.dataJson))
      const answer =
        !reason &&
        (await this.save(
          `/v1/projects/${change.project}/assets/${this.idOf(change.photo)}/versions`,
          'PUT',
          JSON.parse(change.dataJson ?? '{}')
        ))
      if (!answer) this.hold(change, reason ?? 'server-old')
      else if (accepted(answer)) await lib.write(settled(lib, change))
      else if (answer.status !== 404) this.hold(change, 'refused')
      else if ((await this.worthAnother([change])).size) {
        const next = await this.ask(
          `/v1/projects/${change.project}/assets/${this.idOf(change.photo)}/versions`,
          'PUT',
          JSON.parse(change.dataJson ?? '{}')
        )
        if (accepted(next)) await lib.write(settled(lib, change))
        else this.hold(change, 'refused')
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
      const reason = await this.waitsFor(dataOf(change.dataJson))
      const answer =
        !reason && (await this.save('/v1/looks', 'PUT', JSON.parse(change.dataJson ?? '{}')))
      if (!answer) lib.held.set(change.id, reason ?? 'server-old')
      else if (accepted(answer)) await lib.write(settled(lib, change))
      else lib.held.set(change.id, 'refused')
    }
  }
}

const marksIn = (changes: Change[]) => changes.filter(({ kind }) => kind === 'phone-marks')

const isSame = (one: unknown, two: unknown) =>
  JSON.stringify(one ?? null) === JSON.stringify(two ?? null)

const halves = <T>(all: T[]): T[][] => {
  const middle = Math.ceil(all.length / 2)
  return [all.slice(0, middle), all.slice(middle)]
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
/** A backup says so with each photo, and would put it off until its end. */
const LATEST_MS = 10_000
const running = new WeakMap<Library, Promise<boolean>>()
const again = new WeakSet<Library>()
let timer: ReturnType<typeof setTimeout> | undefined
/** Since when something waits for `syncSoon`. */
let asked: number | null = null

function stopTimer() {
  clearTimeout(timer)
  asked = null
}

/** Sends what can be sent now. Returns false if the server could not be reached. */
export function sync(lib: Library): Promise<boolean> {
  if (lib.alone || lib.closed) return Promise.resolve(true)
  const now = running.get(lib)
  if (now) {
    again.add(lib)
    return now
  }
  const work = (async () => {
    stopTimer()
    try {
      do {
        again.delete(lib)
        await new Sending(lib).all()
      } while (again.has(lib))
      // Somebody may update the server while the app is open.
      if (!lib.closed && [...lib.held.values()].some((reason) => PASSING.has(reason)))
        timer = setTimeout(() => void sync(lib), RETRY_MS)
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
  asked ??= Date.now()
  const wait = Math.min(SOON_MS, asked + LATEST_MS - Date.now())
  timer = setTimeout(
    () => {
      asked = null
      void sync(lib)
    },
    Math.max(0, wait)
  )
}

/** No attempt is left, for example after a logout. */
export const stopSync = stopTimer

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
      state === 'trashed' ||
      state === 'deleted' ||
      state === 'removed' ||
      (state === 'gone' && !onServer)
        ? (state as WaitingFor)
        : gone
          ? 'project-gone'
          : ((lib.held.get(`${rest.project}/${rest.photo}`) as WaitingFor | undefined) ??
            (onServer ? 'connection' : 'upload')),
  }))
}
