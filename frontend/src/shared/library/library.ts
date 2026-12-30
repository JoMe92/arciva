import type { ImageHubAsset } from '../api/hub'
import { expectChanges } from '../hooks/useChanges'
import { AT_ONCE, marks, parts, run, type Row, type Step, type Value } from './rows'

/** Android gives rows to the page as one text, which should not become too long. */
export const PAGE = 5_000
/** Notes about changes that open lists have not asked for. */
const MAX_NOTES = 2_000
const MAX_MOMENTS = 200

export const ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}'
export const EACH_ID = new RegExp(`\\b${ID}\\b`, 'g')

/**
 * A photo has got another ID since the first step of a change, so that nothing was written for
 * it. Its new ID is on its way, and the same request works in a moment.
 */
export class IdChanges extends Error {}

/** What `changes` has for a photo of the phone. The interface sends it after the original. */
export const PHONE_KINDS = ['phone-marks', 'phone-edits'] as const
export type PhoneKind = (typeof PHONE_KINDS)[number]

/**
 * The library of one account on one server, or of nobody. Each statement is limited to its
 * `scope`. A question that is still running after a change of the account ends in the old one.
 */
export class Library {
  /** Photos that this library has shown, so that a missing row is no photo of the server. */
  readonly seen = new Set<string>()
  /** Where the pages of merged lists begin, see `lists.ts`. */
  readonly places = new Map<string, Map<number, number>>()
  /**
   * Where the part of the server ended on a page, by the list and the cursor after it. Without a
   * connection, nobody can look for it again after `places` were forgotten.
   */
  readonly ends = new Map<string, number>()
  /** Lists that began without the server, so that all of their pages come from the phone. */
  readonly without = new Set<string>()
  /** How many photos of the server a merged list had, by the same key. */
  readonly totals = new Map<string, number>()
  /**
   * Photos of the server that came with the first page of a list, and had no room on it because of
   * those of the phone. They follow after `place` photos of the server, and then those at `cursor`.
   */
  readonly rest = new Map<
    string,
    { place: number; cursor: number; before: ImageHubAsset[]; total: number }
  >()
  /** Projects on the pages of a list so far, see `hubProjects`. */
  readonly listed = new Map<string, Set<string>>()
  /** Photos and projects that cannot get their changes at the moment. */
  readonly held = new Map<string, string>()

  /** From now on, the login of the page can be that of another account. */
  closed = false

  private readonly renamed = new Map<string, string>()
  /** The other way round: all earlier IDs of a photo. */
  private readonly earlier = new Map<string, string[]>()
  private turn: Promise<unknown> = Promise.resolve()
  private notes: { id: string; number: number }[] = []
  private number = 0
  /** Changes up to this number are not in `notes` any more. */
  private forgotten = 0
  /** What `until` of an answer means here. The server has another clock. */
  private readonly moments = new Map<string, number>()

  constructor(readonly scope: string) {}

  /** There is no server. */
  get alone() {
    return this.scope === ''
  }

  /** Whose library it is. Empty without a server. */
  get account() {
    return this.scope.slice(this.scope.lastIndexOf(' ') + 1)
  }

  async rows<T = Row>(sql: string, ...values: Value[]): Promise<T[]> {
    const [{ rows }] = await run([{ sql, values }])
    return rows as T[]
  }

  async one<T = Row>(sql: string, ...values: Value[]): Promise<T | undefined> {
    return (await this.rows<T>(sql, ...values))[0]
  }

  /** `sql` needs a fixed order. */
  async allRows<T = Row>(sql: string, ...values: Value[]): Promise<T[]> {
    const found: T[] = []
    for (;;) {
      const page = await this.rows<T>(`${sql} LIMIT ${PAGE} OFFSET ${found.length}`, ...values)
      if (!found.length && page.length < PAGE) return page
      for (const row of page) found.push(row)
      if (page.length < PAGE) return found
    }
  }

  /** `sql` has `(IN)` where the IDs belong, as the last of its values. */
  async rowsOf<T = Row>(ids: readonly string[], sql: string, ...values: Value[]): Promise<T[]> {
    const found: T[] = []
    for (const part of parts(ids, AT_ONCE))
      found.push(
        ...(await this.rows<T>(sql.replace('(IN)', `(${marks(part)})`), ...values, ...part))
      )
    return found
  }

  write = (steps: Step[]) => run(steps)

  /** One after the other: work that reads a row, and writes it again with something else in it. */
  inTurn<T>(work: () => Promise<T>): Promise<T> {
    const done = this.turn.then(work)
    this.turn = done.catch(() => undefined)
    return done
  }

  /** The user has changed these photos, which may be what they waited for. */
  release(project: string, ids: readonly string[]) {
    for (const id of ids) this.held.delete(`${project}/${id}`)
  }

  // Photos whose ID has changed.

  rename(from: string, to: string) {
    if (from === to) return
    const all = [...(this.earlier.get(from) ?? []), from].filter((id) => id !== to)
    this.earlier.delete(from)
    this.renamed.delete(to)
    for (const old of all) this.renamed.set(old, to)
    this.earlier.set(to, [...(this.earlier.get(to) ?? []), ...all])
    if (this.seen.delete(from)) this.seen.add(to)
    this.note([from, to])
  }

  /** The ID that counts now. */
  idOf = (id: string) => this.renamed.get(id) ?? id

  /** An address or a content in which old IDs are replaced. */
  withPresentIds(text: string): string {
    return this.renamed.size ? text.replace(EACH_ID, this.idOf) : text
  }

  // What open lists have to hear of.

  /** Without `wake`, whoever asked has the new state already. */
  note(ids: Iterable<string>, wake = true) {
    this.places.clear()
    let any = false
    for (const id of ids) {
      any = true
      this.notes.push({ id, number: ++this.number })
    }
    if (!any) return
    if (this.notes.length > MAX_NOTES) {
      const old = this.notes.splice(0, this.notes.length - MAX_NOTES)
      this.forgotten = old[old.length - 1].number
    }
    if (wake) expectChanges()
  }

  /** Everything may be different. */
  noteAll() {
    this.places.clear()
    this.notes = []
    this.forgotten = ++this.number
    expectChanges()
  }

  /** To be asked before the rows are read, for `keepMoment`. */
  now = () => this.number

  keepMoment(until: string, number: number) {
    // Two answers can have the same time. The earlier number leaves nothing out.
    this.moments.set(until, Math.min(this.moments.get(until) ?? number, number))
    if (this.moments.size > MAX_MOMENTS) this.moments.delete(this.moments.keys().next().value!)
  }

  /** Photos that are different since then. Null if nobody knows. */
  since(until: string): string[] | null {
    const number = this.moments.get(until)
    if (number === undefined || number < this.forgotten) return null
    return [...new Set(this.notes.filter((note) => note.number > number).map(({ id }) => id))]
  }
}
