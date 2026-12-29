import { t } from '../i18n'
import type { Library } from './library'
import { PHONE_PROJECT, putIntoPhoneProject, UNTOUCHED } from './phoneProject'
import { checksum, NEW_ID, parts, type Step, type Value } from './rows'
import { COPIED, COPIED_PROJECT, copySteps } from './takeOver'
import { dataOf } from './waiting'
import { adopt } from './writes'

/**
 * Projects, stars and edits as a file, which is their only protection without a server. It names
 * photos by their checksum, and says nothing about accounts, servers or places on the phone.
 *
 * A file is read as if it were another library on this phone, see `takeOver.ts`. So the same rules
 * hold: the same photo is found by its checksum, and what is newer here stays.
 */

const FORMAT = 'arciva-edits'
const VERSION = 1

/** Reading needs several times as much memory. */
export const MAX_BYTES = 64 * 1024 * 1024
const MAX_PHOTOS = 200_000
const MAX_PROJECTS = 10_000
const MAX_LINKS = 400_000
/** Characters of the edits of one photo. */
const MAX_EDITS = 4_000_000
const MAX_DEPTH = 16

type Edits = Record<string, unknown>
type SavedVersion = { name: string; edits: Edits; at: number }
type SavedLink = {
  /** Its place in the list of photos. */
  photo: number
  rating: number | null
  label: string | null
  flag: string | null
  /** Empty if the user has taken all edits away. */
  edits: Edits | null
  added: number | null
  updated: number | null
  versions: SavedVersion[]
}
type SavedPhoto = {
  sha256: string
  name: string | null
  type: string | null
  size: number | null
  width: number | null
  height: number | null
  taken: number | null
}
type SavedProject = {
  id: string
  title: string
  client: string | null
  note: string | null
  tags: string[]
  archived: boolean
  created: number | null
  updated: number | null
  /** The one that the app has made itself. */
  phone: boolean
  photos: SavedLink[]
}
type SavedLook = { data: Edits; at: number }
export type EditsFile = {
  format: typeof FORMAT
  version: number
  saved: number
  photos: SavedPhoto[]
  projects: SavedProject[]
  looks: SavedLook[]
}

// Saving

const isEmpty = (file: EditsFile) => !file.projects.length && !file.looks.length

/** `left` photos could not be read, so nobody could find them again. */
export type ToSave = { text: string; photos: number; left: number }

type LinkRow = {
  project: string
  photo: string
  rating: number | null
  label: string | null
  flag: string | null
  editsJson: string | null
  addedAt: number | null
  updatedAt: number | null
}

/**
 * A project that the server has deleted is not shown any more, and not saved. The exception are
 * photos `i` with changes that never reached the server and that have no other project: "This
 * phone" shows them as waiting, and the file is their only copy.
 */
const COUNTS = `(projects.gone = 0 OR EXISTS (SELECT 1 FROM changes c WHERE c.scope = projects.scope
  AND c.project = i.project AND c.photo = i.photo AND c.kind IN ('phone-marks', 'phone-edits', 'version')))`

/** All that the user has made here. Null if there is nothing. */
export async function editsToSave(lib: Library, now = Date.now()): Promise<ToSave | null> {
  // Changes of a deleted project go to another one of the photo, as before each sending.
  await adopt(lib)
  const chosen = `FROM inProjects i JOIN photos ON photos.id = i.photo AND photos.scope = ?
    JOIN projects ON projects.id = i.project AND projects.scope = photos.scope AND ${COUNTS}
    WHERE (coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL OR projects.id NOT IN
      (SELECT value FROM facts WHERE scope = '' AND name = '${PHONE_PROJECT}'))`
  const unread = await lib.allRows<{ id: string }>(
    `SELECT DISTINCT photos.id ${chosen} AND photos.sha256 IS NULL
     AND photos.state IN ('here', 'removed')`,
    lib.scope
  )
  for (const part of parts(unread, 20)) await checksum(part.map(({ id }) => id))

  const photos: SavedPhoto[] = []
  const places = new Map<string, number>()
  let left = 0
  const rows = await lib.allRows<SavedPhoto & { id: string }>(
    `SELECT photos.id, sha256, name, type, size, width, height, taken FROM photos
     WHERE photos.id IN (SELECT i.photo ${chosen}) ORDER BY taken, photos.id`,
    lib.scope
  )
  const byContent = new Map<string, number>()
  for (const { id, ...photo } of rows) {
    if (!photo.sha256) {
      left += 1
      continue
    }
    const place = byContent.get(photo.sha256) ?? photos.push(photo) - 1
    byContent.set(photo.sha256, place)
    places.set(id, place)
  }
  const versions = new Map<string, SavedVersion[]>()
  for (const row of await lib.allRows<{
    project: string
    photo: string
    dataJson: string
    at: number
  }>(
    "SELECT project, photo, dataJson, at FROM changes WHERE scope = ? AND kind = 'version' ORDER BY at, id",
    lib.scope
  )) {
    const { name, adjustments } = JSON.parse(row.dataJson) as { name: string; adjustments: Edits }
    const key = `${row.project}/${row.photo}`
    versions.set(key, [...(versions.get(key) ?? []), { name, edits: adjustments, at: row.at }])
  }
  const links = new Map<string, SavedLink[]>()
  for (const row of await lib.allRows<LinkRow>(
    `SELECT i.* ${chosen} ORDER BY i.project, i.addedAt, i.photo`,
    lib.scope
  )) {
    const photo = places.get(row.photo)
    if (photo === undefined) continue
    const { project, rating, label, flag, editsJson, addedAt: added, updatedAt: updated } = row
    const link: SavedLink = {
      photo,
      rating,
      label,
      flag,
      edits: editsJson ? ((JSON.parse(editsJson) as { quick_fix?: Edits }).quick_fix ?? {}) : null,
      added,
      updated,
      versions: versions.get(`${project}/${row.photo}`) ?? [],
    }
    links.set(project, [...(links.get(project) ?? []), link])
  }
  const projects = await lib.allRows<{
    id: string
    title: string | null
    dataJson: string | null
    createdAt: number | null
    updatedAt: number | null
    phone: number
  }>(
    `SELECT id, title, dataJson, createdAt, updatedAt, id IN
       (SELECT value FROM facts WHERE scope = '' AND name = '${PHONE_PROJECT}') AS phone
     FROM projects WHERE scope = ? AND NOT (scope = '' AND ${UNTOUCHED})
       AND (gone = 0 OR EXISTS (SELECT 1 FROM inProjects i WHERE i.project = projects.id AND ${COUNTS}))
     ORDER BY createdAt, id`,
    lib.scope
  )
  const looks = await lib.allRows<{ dataJson: string; at: number }>(
    "SELECT dataJson, at FROM changes WHERE scope = ? AND kind = 'look' ORDER BY at, id",
    lib.scope
  )
  const file: EditsFile = {
    format: FORMAT,
    version: VERSION,
    saved: now,
    photos,
    projects: projects.map((row) => {
      const {
        client = null,
        note = null,
        tags = [],
        archived = false,
      } = dataOf<Pick<SavedProject, 'client' | 'note' | 'tags' | 'archived'>>(row.dataJson)
      return {
        id: row.id,
        title: row.title ?? '',
        client,
        note,
        tags,
        archived: Boolean(archived),
        created: row.createdAt,
        updated: row.updatedAt,
        phone: row.phone > 0,
        photos: links.get(row.id) ?? [],
      }
    }),
    looks: looks.map(({ dataJson, at }) => ({ data: JSON.parse(dataJson) as Edits, at })),
  }
  if (isEmpty(file)) return null
  const text = JSON.stringify(file)
  if (new Blob([text]).size > MAX_BYTES)
    throw new Error(t('There are too many edits for one file.'))
  return { text, photos: photos.length, left }
}

// Reading. The file may come from anywhere, so nothing of it is believed.

class Broken extends Error {}

type Fields = Record<string, unknown>
const fail = (): never => {
  throw new Broken()
}
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const fields = (value: unknown): Fields => (isFields(value) ? value : fail())
const list = (value: unknown, most: number): unknown[] =>
  Array.isArray(value) && value.length <= most ? (value as unknown[]) : fail()
const text = (value: unknown, most: number): string =>
  typeof value === 'string' && value.length <= most ? value : fail()
const optional = <T>(value: unknown, read: (value: unknown) => T): T | null =>
  value === null || value === undefined ? null : read(value)
const whole =
  (least: number, most: number) =>
  (value: unknown): number =>
    Number.isInteger(value) && (value as number) >= least && (value as number) <= most
      ? (value as number)
      : fail()
const oneOf =
  (...known: string[]) =>
  (value: unknown): string =>
    known.includes(value as string) ? (value as string) : fail()

const size = whole(0, Number.MAX_SAFE_INTEGER)
const pixels = whole(0, 1_000_000)
/** 1900 to 2200, as photos can have a wrong clock. */
const taken = whole(-2_208_988_800_000, 7_258_118_400_000)
const LABELS = ['none', 'red', 'yellow', 'green', 'blue', 'purple']
const FLAGS = ['none', 'picked', 'rejected']

/** Only what JSON of edits has, and not so deep that a page that walks through it ends. */
function isPlain(value: unknown, depth = 0): boolean {
  if (value === null || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value === 'string') return value.length <= 10_000
  if (depth >= MAX_DEPTH) return false
  return Object.entries(value as object).every(
    ([name, part]) => name !== '__proto__' && isPlain(part, depth + 1)
  )
}

/** The parts of edits that are not a group of fields. */
const LISTS = ['pointColors', 'retouch', 'layers']
const VALUES = ['profile', 'neutral']

/**
 * The editor walks through the lists, and counts any other wrong value as not set. Whether each
 * number makes sense is for the server to say: it refuses this photo alone, and the rest goes on.
 */
function hasShape(value: Edits): boolean {
  const areFields = (entries: unknown) => Array.isArray(entries) && entries.every(isFields)
  return Object.entries(value).every(([name, part]) => {
    if (part === null || VALUES.includes(name)) return true
    if (!LISTS.includes(name)) return isFields(part)
    if (!areFields(part)) return false
    return (part as Fields[]).every(
      ({ mask, adjustments }) =>
        (mask == null || areFields(mask)) &&
        (adjustments == null || (isFields(adjustments) && hasShape(adjustments)))
    )
  })
}
function edits(value: unknown): Edits {
  const found = fields(value)
  const isFine = isPlain(found) && hasShape(found) && JSON.stringify(found).length <= MAX_EDITS
  return isFine ? found : fail()
}
/** Masks and patches are files of a server, which the phone does not have. */
const needsImages = (value: Edits) => /"image":"/.test(JSON.stringify(value))

/** Throws a message for the user. Afterwards, each value has its type and a sensible size. */
export function parseEdits(content: string, now = Date.now()): EditsFile {
  let raw: unknown
  try {
    raw = JSON.parse(content)
  } catch {
    raw = null
  }
  if (!isFields(raw) || raw.format !== FORMAT)
    throw new Error(
      t('This is no file with edits of Arciva, or it is broken. Nothing was changed.')
    )
  if (typeof raw.version === 'number' && raw.version > VERSION)
    throw new Error(t('A newer version of Arciva has saved this file. Update the app to read it.'))
  // A time in the future would win against everything that is changed later.
  const time = (value: unknown) => Math.min(size(value), now)
  try {
    const photos = list(raw.photos, MAX_PHOTOS).map((one): SavedPhoto => {
      const photo = fields(one)
      const sha256 = text(photo.sha256, 64)
      return {
        sha256: /^[0-9a-f]{64}$/.test(sha256) ? sha256 : fail(),
        name: optional(photo.name, (value) => text(value, 1_000)),
        type: optional(photo.type, (value) => text(value, 100)),
        size: optional(photo.size, size),
        width: optional(photo.width, pixels),
        height: optional(photo.height, pixels),
        taken: optional(photo.taken, taken),
      }
    })
    let links = 0
    const link = (one: unknown): SavedLink => {
      const row = fields(one)
      if ((links += 1) > MAX_LINKS) fail()
      return {
        photo: whole(0, photos.length - 1)(row.photo),
        rating: optional(row.rating, whole(0, 5)),
        label:
          optional(row.label, (value) => oneOf(...LABELS)(text(value, 20).toLowerCase())) &&
          (row.label as string),
        flag: optional(row.flag, oneOf(...FLAGS)),
        edits: optional(row.edits, edits),
        added: optional(row.added, time),
        updated: optional(row.updated, time),
        versions: list(row.versions ?? [], 1_000).map((entry) => {
          const version = fields(entry)
          return {
            name: text(version.name, 500),
            edits: edits(version.edits),
            at: time(version.at),
          }
        }),
      }
    }
    const projects = list(raw.projects, MAX_PROJECTS).map((one): SavedProject => {
      const project = fields(one)
      return {
        id: /^[0-9a-f-]{36}$/.test(text(project.id, 36)) ? (project.id as string) : fail(),
        title: text(project.title, 1_000),
        client: optional(project.client, (value) => text(value, 1_000)),
        note: optional(project.note, (value) => text(value, 100_000)),
        tags: list(project.tags ?? [], 1_000).map((tag) => text(tag, 200)),
        archived: project.archived === true,
        created: optional(project.created, time),
        updated: optional(project.updated, time),
        phone: project.phone === true,
        photos: list(project.photos, MAX_PHOTOS).map(link),
      }
    })
    const isOnce = (values: string[]) => new Set(values).size === values.length || fail()
    isOnce(photos.map(({ sha256 }) => sha256))
    isOnce(projects.map(({ id }) => id))
    projects.forEach((project) => isOnce(project.photos.map(({ photo }) => String(photo))))
    const looks = list(raw.looks ?? [], 10_000).map((one) => {
      const look = fields(one)
      const data = edits(look.data)
      text(data.name, 500)
      edits(data.adjustments)
      return { data, at: time(look.at) }
    })
    return { format: FORMAT, version: VERSION, saved: time(raw.saved), photos, projects, looks }
  } catch (error) {
    if (!(error instanceof Broken)) throw error
    throw new Error(t('This file is broken. Nothing was changed.'))
  }
}

/** Where the rows of a file are for a moment. No library has such a name. */
const FROM = 'file'
const idOfProject = (id: string) => `${FROM}/${id}`
const idOfPhoto = (place: number) => `${FROM}/${place}`

const clear: Step[] = [
  {
    sql: `DELETE FROM inProjects WHERE photo IN (SELECT id FROM photos WHERE scope = '${FROM}')`,
  },
  ...['photos', 'projects', 'changes', 'facts'].map((table) => ({
    sql: `DELETE FROM ${table} WHERE scope = '${FROM}'`,
  })),
]

/** Many rows with few statements. */
function insert(into: string, columns: string[], rows: Value[][]): Step[] {
  const row = `(${columns.map(() => '?').join(', ')})`
  return parts(rows, Math.floor(900 / columns.length)).map((part) => ({
    sql: `INSERT INTO ${into} (${columns.join(', ')}) VALUES ${part.map(() => row).join(', ')}`,
    values: part.flat(),
  }))
}

export type ReadEdits = {
  photos: number
  /** So many of them are not on this phone. Their stars and edits wait for them. */
  missing: number
  /** Edits with masks or patches of a server, which the phone cannot show. */
  left: number
}

/** Brings the content into the open library. What is newer here stays. */
export async function readEdits(
  lib: Library,
  file: EditsFile,
  look: () => Promise<unknown>,
  now = Date.now()
): Promise<ReadEdits> {
  const before = await editsState(lib, now)
  // Photos of the gallery that may be one of the file, and that nobody has read yet.
  const sizes = new Set(file.photos.map((photo) => photo.size))
  const unread = await lib.allRows<{ id: string; size: number | null }>(
    `SELECT id, size FROM photos WHERE scope = ? AND sha256 IS NULL AND state IN ('here', 'removed')`,
    lib.scope
  )
  for (const part of parts(
    unread.filter((photo) => sizes.has(photo.size)),
    20
  ))
    await checksum(part.map(({ id }) => id))
  // Otherwise there would be two of them, one of this file and one that the app makes later.
  if (lib.alone && file.projects.some(({ phone }) => phone)) await putIntoPhoneProject(lib, [])

  let left = 0
  const usable = (value: Edits | null) => {
    if (!value || !needsImages(value)) return value
    left += 1
    return null
  }
  const links = file.projects.flatMap((project) =>
    project.photos.map((link) => ({ ...link, project: idOfProject(project.id) }))
  )
  const versions = links.flatMap(({ versions: all, project, photo }) =>
    all
      .filter((version) => usable(version.edits))
      .map(({ name, edits: adjustments, at }): Value[] => [
        project,
        idOfPhoto(photo),
        JSON.stringify({ name, adjustments }),
        at,
      ])
  )
  const looks = file.looks.filter(({ data }) => usable(data))
  const steps: Step[] = [
    ...insert(
      'photos',
      [
        'id',
        'scope',
        'state',
        'sha256',
        'name',
        'type',
        'size',
        'width',
        'height',
        'taken',
        'onServer',
      ],
      file.photos.map((photo, place) => [
        idOfPhoto(place),
        FROM,
        // The gallery finds its file by the checksum, now or when the photo comes.
        'gone',
        photo.sha256,
        photo.name,
        photo.type,
        photo.size,
        photo.width,
        photo.height,
        photo.taken,
        0,
      ])
    ),
    ...insert(
      'projects',
      ['id', 'scope', 'title', 'dataJson', 'createdAt', 'updatedAt', 'confirmed', 'gone'],
      file.projects.map(({ id, title, client, note, tags, archived, created, updated }) => [
        idOfProject(id),
        FROM,
        title,
        JSON.stringify({ client, note, tags, archived }),
        created,
        updated,
        0,
        0,
      ])
    ),
    ...insert(
      'inProjects',
      ['project', 'photo', 'rating', 'label', 'flag', 'editsJson', 'addedAt', 'updatedAt'],
      links.map((link) => {
        const saved = usable(link.edits)
        const editsJson =
          saved && (Object.keys(saved).length ? JSON.stringify({ quick_fix: saved }) : '{}')
        return [
          link.project,
          idOfPhoto(link.photo),
          link.rating,
          link.label,
          link.flag,
          editsJson,
          link.added,
          link.updated,
        ]
      })
    ),
    ...parts(versions, 100).map((part) => ({
      sql: `WITH all_of (project, photo, data, at) AS (VALUES ${part.map(() => '(?, ?, ?, ?)').join(', ')})
            INSERT INTO changes (id, scope, kind, project, photo, dataJson, at)
            SELECT ${NEW_ID}, '${FROM}', 'version', project, photo, data, at FROM all_of`,
      values: part.flat(),
    })),
    ...looks.map(({ data, at }) => ({
      sql: `INSERT INTO changes (id, scope, kind, dataJson, at) VALUES (${NEW_ID}, '${FROM}', 'look', ?, ?)`,
      values: [JSON.stringify(data), at],
    })),
  ]
  // Projects that are still here, also under the name of an earlier reading, are used again.
  const known = file.projects.map(({ id, phone }) => ({
    sql: `INSERT OR REPLACE INTO facts (scope, name, value)
          SELECT ?, ?, id FROM projects WHERE scope = ? AND gone = 0 AND id = ${
            phone && lib.alone
              ? `(SELECT value FROM facts WHERE scope = '' AND name = '${PHONE_PROJECT}')`
              : '?'
          }`,
    values: [
      lib.scope,
      COPIED_PROJECT + idOfProject(id),
      lib.scope,
      ...(phone && lib.alone ? [] : [id]),
    ],
  }))
  await lib.write([
    ...clear,
    ...steps,
    ...known,
    ...copySteps(FROM, lib.scope, -1, now, t('Before reading a file')),
    {
      // The same file can be read twice.
      sql: `DELETE FROM changes WHERE scope = ? AND kind IN ('version', 'look') AND EXISTS
            (SELECT 1 FROM changes other WHERE other.scope = changes.scope
             AND other.kind = changes.kind AND other.project IS changes.project
             AND other.photo IS changes.photo AND other.dataJson = changes.dataJson
             AND other.rowid < changes.rowid)`,
      values: [lib.scope],
    },
    {
      // The next file is another one.
      sql: 'DELETE FROM facts WHERE scope = ? AND name = ?',
      values: [lib.scope, COPIED + FROM],
    },
    // If there was nothing else, this file has it all, and no reminder is needed.
    ...(before.saved === null && !before.hasNew
      ? [keep(lib, SAVED, Math.min(file.saved, now))]
      : []),
    ...clear,
  ])
  lib.held.clear()
  await look()
  lib.noteAll()
  let missing = 0
  for (const part of parts(file.photos)) {
    const row = await lib.one<{ n: number }>(
      `SELECT count(DISTINCT sha256) AS n FROM photos WHERE scope = ? AND state <> 'gone'
       AND sha256 IN (${part.map(() => '?').join(', ')})`,
      lib.scope,
      ...part.map(({ sha256 }) => sha256)
    )
    missing += part.length - (row?.n ?? 0)
  }
  return { photos: file.photos.length, missing, left }
}

// When the app reminds of it

const SAVED = 'edits.saved'
const ASKED = 'edits.asked'
const PAUSE = 30 * 86_400_000

const factsOf = async (lib: Library) =>
  new Map(
    (
      await lib.allRows<{ name: string; value: string }>(
        'SELECT name, value FROM facts WHERE scope = ? AND name IN (?, ?)',
        lib.scope,
        SAVED,
        ASKED
      )
    ).map(({ name, value }) => [name, Number(value)])
  )

const keep = (lib: Library, name: string, value: number): Step => ({
  sql: 'INSERT OR REPLACE INTO facts (scope, name, value) VALUES (?, ?, ?)',
  values: [lib.scope, name, String(value)],
})
/** `at` is the time at which the content of the file was read. */
export const noteSaved = (lib: Library, at: number) => lib.write([keep(lib, SAVED, at)])
export const noteAsked = (lib: Library, now = Date.now()) => lib.write([keep(lib, ASKED, now)])

export type EditsState = {
  /** When the last file was saved. */
  saved: number | null
  /** Whether there are stars or edits that no file has. */
  hasNew: boolean
  /** At the first ones, and again a month after the last file or the last question. */
  remind: boolean
}

export async function editsState(lib: Library, now = Date.now()): Promise<EditsState> {
  const facts = await factsOf(lib)
  const saved = facts.get(SAVED) ?? null
  const row = await lib.one(
    `SELECT 1 FROM inProjects i JOIN photos ON photos.id = i.photo
     JOIN projects ON projects.id = i.project AND ${COUNTS} WHERE photos.scope = ?
     AND coalesce(i.rating, i.label, i.flag, i.editsJson) IS NOT NULL
     AND coalesce(i.updatedAt, i.addedAt, 0) > ? LIMIT 1`,
    lib.scope,
    saved ?? -1
  )
  const last = Math.max(saved ?? -Infinity, facts.get(ASKED) ?? -Infinity)
  return { saved, hasNew: Boolean(row), remind: lib.alone && Boolean(row) && now - last > PAUSE }
}
