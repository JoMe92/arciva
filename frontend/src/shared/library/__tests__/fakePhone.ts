import kotlin from '../../../../../mobile/android/app/src/main/kotlin/io/github/jome92/arciva/library/LibraryDatabase.kt?raw'
import type { BackupRule } from '../../backup'
import type { Result, Step, Value } from '../rows'

/**
 * The plugin `ArcivaLibrary` with a real SQLite, which Node brings along, and the tables that the
 * app for Android makes. So a column that is missing there fails here.
 */

type Statement = {
  all: (...values: unknown[]) => Record<string, string | number | null>[]
  run: (...values: unknown[]) => { changes: number | bigint }
}
type Database = { exec: (sql: string) => void; prepare: (sql: string) => Statement }
type Node = {
  process: {
    getBuiltinModule: (name: string) => { DatabaseSync: new (path: string) => Database }
  }
}
const { DatabaseSync } = (globalThis as unknown as Node).process.getBuiltinModule('node:sqlite')

const first = kotlin.slice(kotlin.indexOf('FIRST = listOf('))
const upgrades = kotlin.slice(
  kotlin.indexOf('val UPGRADES ='),
  kotlin.indexOf('private val FIRST =')
)
const TABLES = [
  ...[...first.matchAll(/"""(CREATE [^"]*)"""|"(CREATE [^"]*)"/g)].map(
    ([, long, short]) => long ?? short
  ),
  // Then the steps of the later versions.
  ...[...upgrades.matchAll(/\.execSQL\(\s*(?:"""([^"]*)"""|"([^"]*)")/g)].map(
    ([, long, short]) => long ?? short
  ),
]

/** What SQLite 3.18 of Android 8 does not know, or what the plugin refuses. */
const TOO_NEW =
  /\bDO UPDATE\b|\bRETURNING\b|\bOVER\s*\(|\biif\s*\(|\bFILTER\s*\(|\bNULLS (FIRST|LAST)\b|->|\bjson|\b(TRUE|FALSE)\b|\bUPDATE\b(?:(?!\bWHERE\b|\bSELECT\b|\()[\s\S])*\bFROM\b/i
const ALLOWED = /^\s*(SELECT|INSERT|UPDATE|DELETE|WITH)\b/i

export type PhotoSeed = {
  id: string
  scope?: string
  state?: string
  name?: string
  type?: string
  taken?: number
  added?: number
  sha256?: string | null
  size?: number
  width?: number
  height?: number
  kind?: string | null
  rule?: string | null
  replacedBy?: string | null
  onServer?: boolean
}

export class FakePhone {
  readonly db = new DatabaseSync(':memory:')
  rules: Partial<BackupRule>[] = []
  /** What the user allows. The app asks for it with `allow`, and then has `allows`. */
  access: 'all' | 'selected' | 'none' = 'all'
  allows: 'all' | 'selected' | 'none' = 'all'
  albums: { id: string; name: string; photos: number; chosen: boolean; rule?: string }[] = []
  /** Folders with copies of cards, without a server. */
  copies: Pick<BackupRule, 'id' | 'project' | 'title'>[] = []
  /** What the plugin for memory cards answers. Without it, the app has none. */
  card: ((method: string, options: Record<string, unknown>) => object) | null = null
  /** The same for photos that other apps share. */
  share: ((method: string, options: Record<string, unknown>) => object) | null = null
  /** Whose rules they are. Undefined for the account of the library. */
  rulesOf: string | null | undefined
  /** Whether the user has chosen to work without a server. Undefined in an app that is older. */
  alone: boolean | undefined
  canConnect = true
  private canSwitch = false
  switches: boolean[] = []

  withServerSwitch() {
    this.canSwitch = true
    this.alone = this.scope === ''
    const app = (window as unknown as { Capacitor: { plugins: string[] } }).Capacitor
    app.plugins.push('ArcivaServer')
  }

  /** How often the page asked for it. */
  askedAlone = 0
  /** The projects that the page has named after a library was taken over. */
  rulesTaken: Record<string, string>[] = []
  /** And the one that the app had made for rules without a project. */
  ownTaken: { project: string; title?: string }[] = []
  /** What Android does with the files that go into the trash. Without it, the phone has no trash. */
  trash: ((ids: string[]) => { photos: string[]; kept: number; cancelled: boolean }) | null = null
  /** The checksums of files, and which ones were read. */
  contents = new Map<string, string>()
  read: string[] = []
  /** What was passed to the app last, and whether the user then chooses a place for it. */
  file: { name: string; text: string } | null = null
  savesFiles = true
  /** As long as the app reads a large gallery. */
  reading?: Promise<void>
  /** Until then, the app counts the photos for the state of the backup. */
  counting?: Promise<void>
  /** Photos whose files are not in the gallery now. */
  readonly withoutFile = new Set<string>()
  /** What a look at the gallery finds again after the file of the library broke. */
  lost: (() => void) | null = null
  /** What the plugin answers next instead of writing. */
  failure: Error | null = null
  private readonly listeners = new Map<string, Set<(data: never) => void>>()

  constructor(public scope: string | null = 'server account') {
    for (const sql of TABLES) this.db.exec(sql)
    Object.assign(window, {
      Capacitor: {
        isNativePlatform: () => true,
        plugins: ['ArcivaLibrary', 'ArcivaBackup', 'ArcivaPhone'],
        nativePromise: async (plugin: string, method: string, options: object) =>
          this.call(plugin, method, options as never),
        addListener: (_: string, event: string, listener: (data: never) => void) => {
          this.listeners.set(event, (this.listeners.get(event) ?? new Set()).add(listener))
        },
      },
    })
  }

  withCards(card: NonNullable<FakePhone['card']>) {
    this.card = card
    const app = (window as unknown as { Capacitor: { plugins: string[] } }).Capacitor
    app.plugins.push('ArcivaCard')
  }

  withShared(share: NonNullable<FakePhone['share']>) {
    this.share = share
    const app = (window as unknown as { Capacitor: { plugins: string[] } }).Capacitor
    app.plugins.push('ArcivaShare')
  }

  /** As after a new start of the app: the page is gone, the file stays. */
  forgetPage = () => this.listeners.clear()
  remove = () => void delete (window as { Capacitor?: unknown }).Capacitor

  tell(event: string, data: object = {}) {
    this.listeners.get(event)?.forEach((listener) => listener(data as never))
  }

  rows = <T = Record<string, Value>>(sql: string, ...values: Value[]): T[] =>
    this.db
      .prepare(sql)
      .all(...values)
      .map((row) => ({ ...row })) as T[]

  photo(seed: PhotoSeed) {
    const row = {
      scope: this.scope ?? '',
      state: 'here',
      name: `${seed.id.slice(0, 4)}.jpg`,
      type: 'image/jpeg',
      size: 1000,
      width: 4000,
      height: 3000,
      taken: Date.UTC(2026, 5, 1),
      added: Date.UTC(2026, 5, 2),
      sha256: `sha-${seed.id}`,
      rule: null,
      ...seed,
      onServer: seed.onServer ? 1 : 0,
    }
    const names = Object.keys(row)
    this.db
      .prepare(`INSERT INTO photos (${names}) VALUES (${names.map(() => '?')})`)
      .run(...Object.values(row))
  }

  /** The upload has ended, and the server said this ID. As `LibraryStore.follow` does it. */
  uploaded(from: string, to = from, state = 'here', onServer = true) {
    if (from !== to) {
      const there = this.rows('SELECT id FROM photos WHERE id = ?', to).length
      this.db.exec('BEGIN')
      if (there) this.db.prepare('DELETE FROM photos WHERE id = ?').run(from)
      else this.db.prepare('UPDATE photos SET id = ? WHERE id = ?').run(to, from)
      this.db.prepare('UPDATE places SET photo = ? WHERE photo = ?').run(to, from)
      this.db.prepare('UPDATE OR REPLACE inProjects SET photo = ? WHERE photo = ?').run(to, from)
      this.db.prepare('UPDATE changes SET photo = ? WHERE photo = ?').run(to, from)
      this.db.exec('COMMIT')
    }
    this.db
      .prepare('UPDATE photos SET onServer = ?, state = ? WHERE id = ?')
      .run(onServer ? 1 : 0, state, to)
    if (from !== to) this.tell('photoId', { from, to })
    this.tell('changed')
  }

  private call(
    plugin: string,
    method: string,
    options: {
      phone?: boolean
      steps: Step[]
      ids: string[]
      email: string
      projects: Record<string, string>
      project?: string
      title?: string
      brief?: boolean
    }
  ) {
    if (plugin === 'ArcivaCard') return this.card?.(method, options as never) ?? {}
    if (plugin === 'ArcivaPhone' && method === 'hasTrash') return { possible: Boolean(this.trash) }
    if (plugin === 'ArcivaPhone' && method === 'trash') {
      const answer = this.trash!((options as unknown as { photos: string[] }).photos)
      for (const id of answer.photos)
        this.db.prepare("UPDATE photos SET state = 'gone' WHERE id = ?").run(id)
      return answer
    }
    if (plugin === 'ArcivaFiles') {
      const { name, data } = options as unknown as { name?: string; data?: string }
      if (method === 'create') this.file = { name: name!, text: '' }
      if (method === 'append') {
        const bytes = Uint8Array.from(atob(data!), (one) => one.charCodeAt(0))
        this.file!.text += new TextDecoder().decode(bytes)
      }
      return method === 'create' ? { id: 'file' } : { saved: this.savesFiles }
    }
    if (plugin === 'ArcivaPhone') throw new Error('not implemented')
    if (plugin === 'ArcivaShare') return this.share?.(method, options as never) ?? {}
    if (plugin === 'ArcivaServer') {
      this.askedAlone++
      if (this.alone === undefined) throw new Error('not implemented')
      if (method === 'startAlone') this.alone = true
      if (method === 'switchLibrary') this.switches.push(Boolean(options.phone))
      return {
        alone: this.alone,
        canConnect: this.canConnect,
        canSwitch: this.canSwitch,
        parked: this.canSwitch && this.alone,
      }
    }
    if (plugin === 'ArcivaBackup' && method === 'takePhoneRules') {
      if (this.failure) throw this.failure
      this.rulesTaken.push(options.projects)
      const { project, title } = options
      if (project) this.ownTaken.push({ project, title })
      return
    }
    if (plugin === 'ArcivaBackup' && method === 'partRules') return
    if (plugin === 'ArcivaBackup') {
      const account = this.rulesOf === undefined ? this.scope?.split(' ').at(-1) : this.rulesOf
      if (method === 'allow') this.access = this.allows
      if (options.brief) return { permitted: this.access === 'all' }
      const status = {
        rules: this.rules,
        copies: this.copies,
        account: account || null,
        permitted: this.access === 'all',
        selected: this.access === 'selected',
        albums: this.albums,
      }
      return this.counting ? this.counting.then(() => status) : status
    }
    if (method === 'run') return { results: this.run(options.steps) }
    if (method === 'loginMark') return { mark: `mark of ${options.email.trim().toLowerCase()}` }
    if (method === 'refresh') {
      const found = { added: 0, gone: 0, back: 0, replaced: 0, left: 0 }
      return this.reading ? this.reading.then(() => found) : found
    }
    if (method === 'findLost') {
      this.lost?.()
      return {}
    }
    if (method === 'removedInGallery') {
      const removed = this.rows<{ id: string }>(
        "SELECT id FROM photos WHERE scope = ? AND state = 'removed'",
        this.scope
      )
      return { ids: removed.map(({ id }) => id).filter((id) => !this.withoutFile.has(id)) }
    }
    if (method === 'checksum') {
      const sumOf = (id: string) => this.contents.get(id) ?? `sha-${id}`
      this.read.push(...options.ids)
      for (const id of options.ids)
        this.db.prepare('UPDATE photos SET sha256 = ? WHERE id = ?').run(sumOf(id), id)
      return { ids: Object.fromEntries(options.ids.map((id) => [id, sumOf(id)])) }
    }
    return { version: 4, scope: this.scope, photos: 0, waiting: 0, gone: 0, broken: 0 }
  }

  private run(steps: Step[]): Result[] {
    if (this.failure) throw this.failure
    this.db.exec('BEGIN')
    try {
      const results = steps.map(({ sql, values = [] }) => {
        if (!ALLOWED.test(sql) || TOO_NEW.test(sql.replace(/'[^']*'/g, "''")))
          throw new Error(`Refused: ${sql}`)
        if (values.length > 999) throw new Error('too many SQL variables')
        const plain = values.map((value) => (typeof value === 'boolean' ? Number(value) : value))
        const statement = this.db.prepare(sql)
        if (/^\s*(SELECT|WITH)/i.test(sql))
          return { rows: statement.all(...plain).map((row) => ({ ...row })), changed: 0 }
        return { rows: [], changed: Number(statement.run(...plain).changes) }
      })
      this.db.exec('COMMIT')
      return results
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }
}

/** An ID in the form of the server, from a short name of hexadecimal digits. */
export const idOf = (name: string) => `${name.padEnd(8, '0')}-0000-4000-a000-000000000000`
