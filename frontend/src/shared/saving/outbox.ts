import { saveManyEdits, updateAssetInteractions, type AssetListItem } from '../api/assets'
import type { ColorLabelValue } from '../api/assets'
import {
  MAX_CHANGES,
  sendDeviceChanges,
  type PhotoChange,
  type ServerMarks,
} from '../api/deviceChanges'
import { losesEdits } from '../api/newEdits'
import { askKeepsNewEdits, isOldServerError, keepsNewEdits } from '../api/oldServer'
import { askFeatures } from '../api/send'
import { isConfirmed, sessionOf } from '../api/session'
import { expectChanges } from '../hooks/useChanges'
import { isNative } from '../native'
import { t } from '../i18n'
import { BrowserChanges, hasUnsaved, keyOf, PAGE, STORAGE_KEY } from './browserChanges'

/**
 * Edits, stars, labels and picks on their way to the server.
 *
 * They are kept in the browser until the server has confirmed them. So nothing is lost
 * without a connection, or when the page is closed right after a change.
 *
 * Changes that arrive late say what they were based on, so that the server can merge them with
 * those of other devices.
 *
 * Edits that an older server would lose a part of stay here until it was updated. All others are
 * sent meanwhile.
 */

export type Marks = {
  rating?: number
  colorLabel?: ColorLabelValue
  picked?: boolean
  rejected?: boolean
}
type Adjustments = Record<string, unknown>
/** What the server had before the change. */
type EditsBase = { adjustments: Adjustments | null; turn: number }
export type Entry = {
  projectId: string
  assetId: string
  /** When it was changed last. */
  at: number
  /** From an earlier visit, so another device may have been faster. */
  restored?: boolean
  /** Only this phone has the photo, so the change arrives without a connection. */
  onPhone?: boolean
} & (
  | { kind: 'edits'; adjustments: Adjustments; base?: EditsBase }
  | { kind: 'marks'; marks: Marks; base?: ServerMarks }
)

/** Where the app for phones keeps what waits, see `library/outboxRows.ts`. All or nothing. */
export type KeptChanges = {
  /** Adds what the browser has kept, unless something newer is there. Returns all that waits. */
  open: (fromBrowser: Entry[]) => Promise<Entry[]>
  save: (changed: Entry[], removed: Entry[]) => Promise<void>
}

/** `server-old`: only edits wait that the server cannot keep before an update. */
export type SaveProblem = 'offline' | 'server' | 'server-old'
export type OutboxState = {
  /** Photos whose changes are not on the server yet. */
  waiting: number
  sending: boolean
  problem: SaveProblem | null
  /** When something was saved last. */
  savedAt: number | null
}
export type OutboxEvent =
  /** `assetIds` were saved as well, but the server did not say what they are like now. */
  | { type: 'saved'; projectId: string; items: AssetListItem[]; assetIds?: string[] }
  | { type: 'refused'; projectId: string; assetIds: string[]; reason: string }
  /** They stay here until the server was updated. */
  | { type: 'server-old'; projectId: string }
  /** Another device changed them as well. The edits that lost are among their versions. */
  | { type: 'merged'; projectId: string; assetIds: string[] }

const PAUSE_MS = 800
const STORE_MS = 1000
const RETRY_MS = [2000, 5000, 15_000, 30_000, 60_000]
const BATCH = 50
const TIMEOUT_MS = 60_000
/** Until then, another device has hardly changed the same photo. */
const LATE_MS = 30_000
/** Browsers send no more than 64 KB for a page that is being closed. */
const KEEPALIVE_BYTES = 60_000

let owner: string | null = null
let browser: BrowserChanges | null = null
/** Only the fields used for conflict resolution. A project can contain thousands of photos. */
type Basis = EditsBase & ServerMarks & { onPhone?: boolean }
const known = new Map<string, Map<string, Basis>>()
// Count each photo once. Keep up to two references per photo (typically edits
// and marks). From the third change across projects, use only a count until
// the last change leaves and look up the full key in entries.
const waitingByPhoto = new Map<string, Entry | [Entry, Entry] | number>()
let phoneChanges = 0
let entries = new Map<string, Entry>()
// New work or an independent confirmation changes the order of the remaining requests.
let revision = 0
let state: OutboxState = { waiting: 0, sending: false, problem: null, savedAt: null }
let sending: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let failures = 0
let stored = true
/** Null if the browser keeps the changes. */
let keep: KeptChanges | null = null
/** One writing session for one open file. It can outlive a logout. */
type AppWrites = {
  app: KeptChanges
  user: string
  waiting: Map<string, Entry>
  /** Only rows touched since the file opened or the app confirmed a write. */
  rows: Map<string, Entry>
  writing?: Promise<void>
  backup?: string
}
let pending: AppWrites | null = null
let opening: Promise<void> | null = null
/** What is still written for the account before. */
let finishing: Promise<void> | null = null
const listeners = new Set<() => void>()
const eventListeners = new Set<(event: OutboxEvent) => void>()

function put(key: string, entry: Entry) {
  const before = entries.get(key)
  const waiting = waitingByPhoto.get(entry.assetId)
  if (typeof waiting === 'number') {
    if (!before) waitingByPhoto.set(entry.assetId, waiting + 1)
  } else if (Array.isArray(waiting)) {
    if (before) waiting[waiting[0] === before ? 0 : 1] = entry
    else waitingByPhoto.set(entry.assetId, 3)
  } else if (waiting && waiting !== before) {
    waitingByPhoto.set(entry.assetId, [waiting, entry])
  } else waitingByPhoto.set(entry.assetId, entry)
  if (before?.onPhone) phoneChanges--
  if (entry.onPhone) phoneChanges++
  entries.set(key, entry)
  revision++
  browser?.dirty.add(key)
  pending?.rows.set(key, entry)
}

function remove(key: string, entry: Entry) {
  entries.delete(key)
  const waiting = waitingByPhoto.get(entry.assetId)
  if (typeof waiting === 'number' && waiting > 1) {
    waitingByPhoto.set(entry.assetId, waiting - 1)
  } else if (Array.isArray(waiting)) {
    waitingByPhoto.set(entry.assetId, waiting[0] === entry ? waiting[1] : waiting[0])
  } else waitingByPhoto.delete(entry.assetId)
  if (entry.onPhone) phoneChanges--
  browser?.dirty.add(key)
  pending?.rows.set(key, entry)
}

export const subscribeOutbox = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const onOutboxEvent = (listener: (event: OutboxEvent) => void) => {
  eventListeners.add(listener)
  return () => void eventListeners.delete(listener)
}
export const outboxState = () => state

const flagOf = ({ picked, rejected }: Marks): ServerMarks['flag'] =>
  rejected ? 'rejected' : picked ? 'picked' : 'none'
const unchanged: Basis = {
  adjustments: null,
  turn: 0,
  rating: 0,
  color_label: 'None',
  flag: 'none',
}

/** A change in flight stays in entries until the server answers. */
export function projectsWithChanges() {
  const projects = new Set<string>()
  for (const entry of entries.values()) projects.add(entry.projectId)
  return projects
}

/** Only when the project list itself has been discarded. Pending edits own their basis. */
export function forgetServerPhotos(projectId: string) {
  known.delete(projectId)
}

/** Changes from now on are based on these photos. */
export function noteServerPhotos(
  projectId: string,
  items: AssetListItem[],
  current: (item: AssetListItem) => boolean = () => true,
  complete = false
) {
  const previous = known.get(projectId)
  const photos = !complete && previous ? previous : new Map<string, Basis>()
  known.set(projectId, photos)
  for (const item of items) {
    // A replacement may have been requested before an edit was confirmed.
    if (!current(item)) {
      const newer = previous?.get(item.id)
      if (complete && newer) photos.set(item.id, newer)
      continue
    }
    const edits = item.metadata_state?.edits?.quick_fix as Adjustments | null | undefined
    const flag = flagOf(item)
    const color_label = item.color_label ?? 'None'
    photos.set(
      item.id,
      !edits &&
        !item.turn &&
        !item.rating &&
        color_label === 'None' &&
        flag === 'none' &&
        !item.on_phone
        ? unchanged
        : {
            adjustments: edits ?? null,
            turn: item.turn ?? 0,
            rating: item.rating ?? 0,
            color_label,
            flag,
            onPhone: item.on_phone,
          }
    )
  }
}
const knownPhoto = (projectId: string, assetId: string) => known.get(projectId)?.get(assetId)
const editsBase = (projectId: string, assetId: string): EditsBase | undefined => {
  const item = knownPhoto(projectId, assetId)
  return item && { adjustments: item.adjustments, turn: item.turn }
}
const isOnPhone = (projectId: string, assetId: string) =>
  knownPhoto(projectId, assetId)?.onPhone && { onPhone: true }
const marksBase = (projectId: string, assetId: string): ServerMarks | undefined => {
  const item = knownPhoto(projectId, assetId)
  return item && { rating: item.rating, color_label: item.color_label, flag: item.flag }
}

const tell = (event: OutboxEvent) => eventListeners.forEach((listener) => listener(event))

/** Closing the page only loses something if the browser could not keep it. */
const stopLeaving = (event: BeforeUnloadEvent) => {
  if (!stored || hasUnsaved()) event.preventDefault()
}

function publish(patch: Partial<OutboxState> = {}) {
  const waiting = waitingByPhoto.size
  const next = { ...state, ...patch, waiting }
  const same = (Object.keys(next) as (keyof OutboxState)[]).every((key) => next[key] === state[key])
  if (waiting || hasUnsaved()) window.addEventListener('beforeunload', stopLeaving)
  else window.removeEventListener('beforeunload', stopLeaving)
  if (same) return
  state = next
  listeners.forEach((listener) => listener())
}

let storing: ReturnType<typeof setTimeout> | undefined

function store(rebased = false) {
  clearTimeout(storing)
  storing = undefined
  if (!owner) return
  if (pending?.rows.size) pending.writing ??= storeInApp(pending)
  else browser?.save(entries, rebased)
}

function backupApp(user: string, waiting = entries, page = PAGE) {
  const key = `${STORAGE_KEY}${user}:${page}`
  try {
    if (waiting.size) localStorage.setItem(key, JSON.stringify([...waiting.values()]))
    else localStorage.removeItem(key)
    stored = true
    return key
  } catch {
    // Full, or switched off. Then the page asks before it is closed.
    stored = false
  }
}

/** A replacement has a new identity, even when only its conflict base changed. */
async function writeRows(writes: AppWrites) {
  const { app, waiting, rows } = writes
  const changed: Entry[] = []
  const removed: Entry[] = []
  for (const [key, entry] of rows) {
    if (waiting.has(key)) changed.push(entry)
    else removed.push(entry)
  }
  await app.save(changed, removed)
  // A server confirmation or another edit can arrive during the write.
  for (const entry of changed) {
    const key = keyOf(entry.kind, entry.projectId, entry.assetId)
    if (waiting.get(key) === entry) rows.delete(key)
  }
  for (const entry of removed) {
    const key = keyOf(entry.kind, entry.projectId, entry.assetId)
    if (!waiting.has(key)) rows.delete(key)
  }
  // Only a failed write leaves a browser copy. Retire it after the last row is safe.
  if (!rows.size && writes.backup) {
    localStorage.removeItem(writes.backup)
    writes.backup = undefined
  }
}

/** Writes what is different, until nothing is. */
async function storeInApp(writes: AppWrites) {
  try {
    // Collect changes made together. Never wait for a later account to open.
    await Promise.resolve()
    while (pending === writes && writes.rows.size) await writeRows(writes)
    if (pending === writes) stored = true
  } catch (error) {
    console.error('The app could not keep a change', error)
    if (pending === writes) writes.backup = backupApp(writes.user) ?? writes.backup
  } finally {
    writes.writing = undefined
  }
}

/** A session can end while the file is being written. Finish only its outstanding rows. */
async function finishWriting(writes: AppWrites) {
  await writes.writing
  if (!writes.rows.size) return
  try {
    await writeRows(writes)
  } catch (error) {
    console.error('The app could not keep a change', error)
    backupApp(writes.user, writes.waiting)
  }
}

/** Combine removals after several requests. Sent twice, a change is still the same. */
function storeSoon() {
  if (!entries.size) store()
  else storing ??= setTimeout(store, STORE_MS)
}

/**
 * Two changes of the same photo as one: what the later one does not say stays, and the earlier one
 * says what both are based on.
 */
export function together(one: Entry, two: Entry): Entry {
  const [first, last] = two.at >= one.at ? [one, two] : [two, one]
  if (first.kind === 'edits' && last.kind === 'edits')
    return { ...last, base: first.base ?? last.base }
  if (first.kind !== 'marks' || last.kind !== 'marks') return last
  const marks = { ...first.marks, ...last.marks }
  // A photo is either picked or rejected.
  if (last.marks.picked) marks.rejected = false
  if (last.marks.rejected) marks.picked = false
  return { ...last, marks, base: first.base ?? last.base }
}

function restore(from: Entry[]) {
  for (const entry of from) add({ ...entry, restored: true })
}

/** Everything that waits is in the file of the app from now on. */
async function openInApp(app: KeptChanges, user: string) {
  const early = entries
  await finishing
  if (entries !== early) return
  const source = new BrowserChanges(user)
  const found = source.read()
  let kept: Entry[]
  try {
    const merged = new Map<string, Entry>()
    for (const entry of found) {
      const key = keyOf(entry.kind, entry.projectId, entry.assetId)
      const other = merged.get(key)
      merged.set(key, { ...(other ? together(other, entry) : entry), restored: true })
    }
    kept = await app.open([...merged.values()])
  } catch (error) {
    // The browser still has its own, and keeps the next ones as well.
    console.error('The app could not read the changes that wait', error)
    if (entries !== early) return
    keep = null
    kept = found
  }
  if (entries !== early) return
  resetEntries()
  restore(kept)
  if (keep) {
    pending = { app, user, waiting: entries, rows: new Map() }
    source.takenOver()
  } else browser = source
  for (const entry of early.values()) add(entry)
}

function resetEntries() {
  entries = new Map()
  waitingByPhoto.clear()
  phoneChanges = 0
}

/**
 * The account the changes belong to. What it left behind is sent now. With `app`, they are ready
 * only when this is done.
 */
export async function openOutbox(user: string | null, app: KeptChanges | null = null) {
  if (user === owner) return opening ?? undefined
  clearTimeout(timer)
  if (browser && (storing !== undefined || browser.dirty.size)) store()
  // The file is not read yet, so nobody knows what these belong to.
  if (owner && keep && !pending && entries.size) backupApp(owner, entries, `${PAGE}-early`)
  if (pending) {
    const work: Promise<void> = Promise.all([finishing, finishWriting(pending)]).then(() => {
      if (finishing === work) finishing = null
    })
    finishing = work
  }
  owner = user
  keep = user ? app : null
  pending = null
  browser = null
  stored = true
  resetEntries()
  opening = null
  sending = null
  known.clear()
  failures = 0
  if (user && keep) {
    const work = openInApp(keep, user)
    opening = work
    await work
    if (opening !== work) return
    opening = null
  } else if (user) {
    const source = new BrowserChanges(user)
    restore(source.read())
    browser = source
  }
  store()
  publish({ problem: null, savedAt: null, sending: false })
  if (entries.size) void sendNow()
  if (!user && finishing) await finishing
}

/** Before Android replaces the page. A server may be unreachable for the whole switch. */
export async function keepBeforeSwitch() {
  await opening
  await finishing
  store()
  await pending?.writing
  if ((!stored && entries.size) || hasUnsaved())
    throw new Error(t('Could not save your changes on this phone.'))
}

/** Before a library of this account opens: whatever belongs to another one stops first. */
export const leaveOutbox = async (next: string) => {
  if (owner !== null && owner !== next) await openOutbox(null)
}

/** Together with an earlier change of the same photo, which says what both are based on. */
function add(entry: Entry) {
  const key = keyOf(entry.kind, entry.projectId, entry.assetId)
  const earlier = entries.get(key)
  put(key, earlier ? together(earlier, entry) : entry)
}

/** A photo has another ID now. Nothing is written or sent for the old one any more. */
export function renamePhoto(from: string, to: string) {
  for (const photos of known.values()) {
    const photo = photos.get(from)
    if (!photo) continue
    photos.delete(from)
    if (!photos.has(to)) photos.set(to, photo)
  }
  const old: [string, Entry][] = []
  entries.forEach((entry, key) => entry.assetId === from && old.push([key, entry]))
  if (!old.length) return
  for (const [key, entry] of old) {
    remove(key, entry)
    add({ ...entry, assetId: to })
  }
  store()
  publish()
}

function schedule(delay: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void sendNow(), delay)
}

const hasPhones = () => phoneChanges > 0
/** While the server does not answer, the next attempt is already planned. */
const isStuck = () => (state.problem === 'offline' || state.problem === 'server') && !hasPhones()

// Inspect each recipe just once, even if a new change interrupts the current delivery.
const needsUpdateByEntry = new WeakMap<Entry, boolean>()

/** The library of the phone takes edits of its photos in any case. */
function isTooNew(entry: Entry): boolean {
  if (entry.kind !== 'edits' || entry.onPhone) return false
  let needsUpdate = needsUpdateByEntry.get(entry)
  if (needsUpdate === undefined) {
    needsUpdate = losesEdits(entry.adjustments)
    needsUpdateByEntry.set(entry, needsUpdate)
  }
  return needsUpdate
}

export function queueEdits(projectId: string, edits: Record<string, Adjustments>) {
  const at = Date.now()
  for (const [assetId, adjustments] of Object.entries(edits)) {
    const key = keyOf('edits', projectId, assetId)
    const earlier = entries.get(key)
    const base = earlier?.kind === 'edits' ? earlier.base : editsBase(projectId, assetId)
    const onPhone = isOnPhone(projectId, assetId)
    put(key, { kind: 'edits', projectId, assetId, at, adjustments, base, ...onPhone })
  }
  store()
  publish()
  if (!isStuck()) schedule(PAUSE_MS)
}

export function queueMarks(projectId: string, assetIds: string[], marks: Marks) {
  const at = Date.now()
  for (const assetId of assetIds) {
    const key = keyOf('marks', projectId, assetId)
    const earlier = entries.get(key)
    const next: Marks = { ...(earlier?.kind === 'marks' ? earlier.marks : {}), ...marks }
    // A photo is either picked or rejected.
    if (marks.picked) next.rejected = false
    if (marks.rejected) next.picked = false
    const base = earlier?.kind === 'marks' ? earlier.base : marksBase(projectId, assetId)
    const onPhone = isOnPhone(projectId, assetId)
    put(key, { kind: 'marks', projectId, assetId, at, marks: next, base, ...onPhone })
  }
  store()
  publish()
  if (!isStuck()) void sendNow()
}

function waitingEntry(kind: Entry['kind'], projectId: string, assetId: string) {
  if (!waitingByPhoto.size) return
  const waiting = waitingByPhoto.get(assetId)
  if (typeof waiting === 'number') return entries.get(keyOf(kind, projectId, assetId))
  if (Array.isArray(waiting)) {
    for (const entry of waiting) {
      if (entry.projectId === projectId && entry.kind === kind) return entry
    }
  } else if (waiting?.projectId === projectId && waiting.kind === kind) return waiting
}

export function waitingEdits(projectId: string, assetId: string): Adjustments | null {
  const entry = waitingEntry('edits', projectId, assetId)
  return entry?.kind === 'edits' ? entry.adjustments : null
}
export function waitingMarks(projectId: string, assetId: string): Marks | null {
  const entry = waitingEntry('marks', projectId, assetId)
  return entry?.kind === 'marks' ? entry.marks : null
}
export function hasWaitingMarks(projectId: string) {
  for (const entry of entries.values()) {
    if (entry.kind === 'marks' && entry.projectId === projectId) return true
  }
  return false
}

/** Removes what was sent, unless it was changed again in the meantime. */
function settle(sent: Entry[]) {
  let rebased = false
  for (const entry of sent) {
    const key = keyOf(entry.kind, entry.projectId, entry.assetId)
    const newer = entries.get(key)
    if (newer === entry) remove(key, entry)
    // It is based on what the server has got now.
    else if (newer?.kind === 'edits' && entry.kind === 'edits' && newer.base) {
      put(key, { ...newer, base: { ...newer.base, adjustments: entry.adjustments } })
      rebased = true
    } else if (newer?.kind === 'marks' && entry.kind === 'marks' && newer.base) {
      put(key, {
        ...newer,
        base: { ...newer.base, ...marksNow(entry.marks, newer.base) },
      })
      rebased = true
    }
  }
  if (browser && rebased) store(rebased)
  else storeSoon()
}

/** Only what the user changed. */
function marksNow(marks: Marks, base: ServerMarks): ServerMarks {
  const { rating, colorLabel, picked, rejected } = marks
  return {
    ...(rating === undefined ? {} : { rating }),
    ...(colorLabel === undefined ? {} : { color_label: colorLabel }),
    ...(picked === undefined && rejected === undefined
      ? {}
      : {
          flag: flagOf({
            picked: picked ?? base.flag === 'picked',
            rejected: rejected ?? base.flag === 'rejected',
          }),
        }),
  }
}

/** `late` changes can be of several projects. */
type Bundle = { projectId: string; list: Entry[]; late?: boolean }

const isLate = (entry: Entry, now = Date.now()) =>
  Boolean(entry.base && (entry.restored || now - entry.at > LATE_MS))

function groupOf(entry: Entry) {
  if (entry.kind === 'edits') return `edits/${entry.projectId}`
  const { rating, colorLabel, picked, rejected } = entry.marks
  return `marks/${entry.projectId}/${rating}/${colorLabel}/${picked}/${rejected}`
}

/** Group once in insertion order. Each request takes its place when its first photo arrives. */
function planBundles(waits: (entry: Entry) => boolean) {
  const now = Date.now()
  let until = Infinity
  let blocked = false
  const phone = hasPhones()
  const late: Bundle[] = []
  const edits: Bundle[] = []
  const marks: Bundle[] = []
  const byPhoto = new Map<string, Bundle>()
  const open = new Map<string, Bundle>()
  for (const entry of entries.values()) {
    if (waits(entry)) {
      blocked = true
      continue
    }
    // Those of the phone do not wait for a connection.
    if (phone && !entry.onPhone) continue
    const { projectId } = entry
    if (isLate(entry, now)) {
      // The server takes each photo once, even when its marks arrive after a full batch.
      const photo = `${projectId}/${entry.assetId}`
      let batch = byPhoto.get(photo)
      if (!batch) {
        if (byPhoto.size % MAX_CHANGES === 0) late.push({ projectId, list: [], late: true })
        batch = late[late.length - 1]
        byPhoto.set(photo, batch)
      }
      batch.list.push(entry)
      continue
    }
    if (entry.base) until = Math.min(until, entry.at + LATE_MS)
    const key = groupOf(entry)
    let batch = open.get(key)
    if (!batch || batch.list.length === BATCH) {
      batch = { projectId, list: [] }
      const requests = entry.kind === 'edits' ? edits : marks
      requests.push(batch)
      open.set(key, batch)
    }
    batch.list.push(entry)
  }
  // Release each request as it leaves. Edits go first, see ageSeconds.
  const requests = [...late, ...edits, ...marks].reverse()
  return { requests, revision, phone, blocked, keeps: keepsNewEdits(), now, until }
}

function currentPlan(plan: ReturnType<typeof planBundles>) {
  const now = Date.now()
  return (
    plan.revision === revision &&
    plan.phone === hasPhones() &&
    plan.keeps === keepsNewEdits() &&
    now >= plan.now &&
    now <= plan.until
  )
}

const toSave = (list: Entry[]) =>
  list.flatMap((entry) =>
    entry.kind === 'edits'
      ? [
          {
            assetId: entry.assetId,
            adjustments: entry.adjustments,
            ageSeconds: entry.restored ? Math.max(0, (Date.now() - entry.at) / 1000) : undefined,
          },
        ]
      : []
  )

/** With what the change is based on. */
export function changeOf(entry: Entry): PhotoChange {
  const photo = { project_id: entry.projectId, asset_id: entry.assetId }
  const changed_at = new Date(entry.at).toISOString()
  if (entry.kind === 'edits') {
    const { adjustments = null, turn = 0 } = entry.base ?? {}
    return { ...photo, edits: { changed_at, base: adjustments, now: entry.adjustments, turn } }
  }
  const base = entry.base ?? {}
  return { ...photo, marks: { changed_at, base, now: marksNow(entry.marks, base) } }
}

async function sendLate(list: Entry[]) {
  const session = entries
  const photos = new Map<string, PhotoChange>()
  for (const entry of list) {
    const key = `${entry.projectId}/${entry.assetId}`
    photos.set(key, { ...photos.get(key), ...changeOf(entry) })
  }
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const device = isNative() ? t('Phone') : t('Browser')
  const answer = await sendDeviceChanges(device, [...photos.values()], { signal })
  if (entries !== session) return
  settle(list)
  type Results = { merged: string[]; gone: string[]; incomplete: string[]; saved: string[] }
  const results = new Map<string, Results>()
  for (const { project_id, asset_id, result, version } of answer) {
    const project = results.get(project_id) ?? { merged: [], gone: [], incomplete: [], saved: [] }
    results.set(project_id, project)
    if (result === 'gone') project.gone.push(asset_id)
    else if (result === 'images_missing') project.incomplete.push(asset_id)
    else {
      project.saved.push(asset_id)
      if (version) project.merged.push(asset_id)
    }
  }
  for (const [projectId, { merged, gone, incomplete, saved }] of results) {
    const refused = (assetIds: string[], reason: string) =>
      assetIds.length && tell({ type: 'refused', projectId, assetIds, reason })
    refused(gone, t('The photo is no longer in this project.'))
    refused(incomplete, t('A file of these edits is missing.'))
    if (merged.length) tell({ type: 'merged', projectId, assetIds: merged })
    // Its photos come with the next question for changes.
    tell({ type: 'saved', projectId, items: [], assetIds: saved })
  }
  expectChanges()
}

async function send({ projectId, list, late }: Bundle) {
  if (late) return sendLate(list)
  const session = entries
  const ids = list.map((entry) => entry.assetId)
  const [first] = list
  // Some networks never answer.
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  if (first.kind === 'marks') {
    const answer = await updateAssetInteractions(
      projectId,
      { assetIds: ids, ...first.marks },
      { signal }
    )
    if (entries !== session) return
    settle(list)
    if (known.has(projectId)) noteServerPhotos(projectId, answer.items)
    tell({ type: 'saved', projectId, items: answer.items })
    return
  }
  const answer = await saveManyEdits(projectId, toSave(list), { signal })
  if (entries !== session) return
  settle(list)
  if (answer.items.length) {
    // The workspace can already be closed by the time the reply arrives.
    if (known.has(projectId)) noteServerPhotos(projectId, answer.items)
    tell({ type: 'saved', projectId, items: answer.items })
  }
  const reasons = new Map<string, string[]>()
  for (const { asset_id, reason } of answer.refused)
    reasons.set(reason, [...(reasons.get(reason) ?? []), asset_id])
  reasons.forEach((assetIds, reason) => tell({ type: 'refused', projectId, assetIds, reason }))
}

/** Whether another attempt with the same content can succeed. */
const worthAnotherTry = (status: number | undefined) =>
  !status || status >= 500 || [401, 408, 425, 429].includes(status)

/** Tries again later. */
function pause(status: number | undefined) {
  publish({ problem: status ? 'server' : 'offline' })
  schedule(RETRY_MS[Math.min(failures, RETRY_MS.length - 1)])
  failures += 1
}

/** What became of the question whether the server keeps all edits. */
type Keeps = { answer: boolean | null; status?: number }

/** Without an answer, `answer` is null. */
async function askServerForEdits(): Promise<Keeps> {
  try {
    return { answer: await askKeepsNewEdits(askFeatures) }
  } catch (error) {
    return { answer: null, status: (error as { status?: number }).status }
  }
}

/** Everything else is sent. These are tried again, as somebody may update the server. */
function waitForUpdate({ answer, status }: Keeps, waits: (entry: Entry) => boolean) {
  if (answer === null) return pause(status)
  // Once, and again after "Try again": every minute would be too often.
  if (state.problem !== 'server-old')
    new Set([...entries.values()].filter(waits).map(({ projectId }) => projectId)).forEach(
      (projectId) => tell({ type: 'server-old', projectId })
    )
  publish({ problem: 'server-old' })
  schedule(RETRY_MS[RETRY_MS.length - 1])
}

async function sendAll() {
  const user = owner
  // Even the same user can have opened another session while the request was in flight.
  const current = entries
  const attempts: Bundle[] = []
  let keeps: Keeps | null = null
  /** Not sent for the sake of an older server. This attempt leaves them alone, whatever they are. */
  const refused = new Set<Entry>()
  const waits = (entry: Entry) => !keepsNewEdits() && (isTooNew(entry) || refused.has(entry))
  let plan: ReturnType<typeof planBundles> | undefined
  for (;;) {
    if (!attempts.length && (!plan || !currentPlan(plan))) {
      plan = planBundles(waits)
      if (!keeps && plan.blocked) {
        keeps = await askServerForEdits()
        if (entries !== current) return
        // The answer or a new edit may have changed what can leave the device.
        continue
      }
    }
    const bundle = attempts.shift() ?? plan?.requests.pop()
    if (!bundle) {
      if (keeps && plan?.blocked) waitForUpdate(keeps, waits)
      return
    }
    // A local library asks this itself, as it also knows changes that need no server.
    if (user && !keep && !isConfirmed(user)) {
      const session = await sessionOf(user)
      if (entries !== current) return
      if (session === 'other' || session === 'unknown') return pause(session === 'other' ? 503 : 0)
    }
    try {
      await send(bundle)
      if (entries !== current) return
      failures = 0
      publish({ problem: keeps && !keeps.answer ? state.problem : null, savedAt: Date.now() })
    } catch (error) {
      if (entries !== current) return
      if (isOldServerError(error)) {
        const { list } = bundle
        const edits = list.filter(({ kind }) => kind === 'edits')
        const isExpected = edits.some((entry) => isTooNew({ ...entry, onPhone: undefined }))
        for (const entry of list) {
          const key = keyOf(entry.kind, entry.projectId, entry.assetId)
          if (entries.get(key) !== entry) continue
          // The server has these photos by now, so the library has passed them on.
          const next = { ...entry, onPhone: undefined }
          put(key, next)
          // Whatever the reason is, the same request must not come again at once.
          if (!isExpected && (entry.kind === 'edits' || !edits.length)) refused.add(next)
        }
        keeps = { answer: false }
        continue
      }
      const { status, message } = error as Error & { status?: number }
      if (worthAnotherTry(status)) {
        pause(status)
        return
      }
      const { projectId, list, late } = bundle
      if (list.length > 1) {
        // One of them may be at fault, so each gets its own chance.
        attempts.push(...list.map((entry) => ({ projectId: entry.projectId, list: [entry], late })))
        continue
      }
      console.error('The server refused a change', error)
      settle(list)
      tell({ type: 'refused', projectId, assetIds: [list[0].assetId], reason: message })
    }
  }
}

/** The user asks for it, and wants to know again why it does not work. */
export function tryAgain() {
  if (state.problem === 'server-old') publish({ problem: null })
  void sendNow()
}

/** Sends everything that waits. Returns whether nothing is left. */
export async function sendNow(): Promise<boolean> {
  clearTimeout(timer)
  if (opening) await opening
  if (sending) {
    await sending
    // Changes that came meanwhile were sent as well, unless there is a problem.
    return !entries.size
  }
  if (!owner || !entries.size) return !entries.size
  const current = entries
  publish({ sending: true })
  sending = sendAll().finally(() => {
    if (entries !== current) return
    sending = null
    publish({ sending: false, ...(entries.size ? {} : { problem: null }) })
  })
  await sending
  return !entries.size
}

/** The browser still finishes these requests when the page is gone. */
function sendWhileClosing() {
  const current = entries
  if (storing !== undefined || browser?.dirty.size) store()
  if (!owner || sending || !isConfirmed(owner)) return
  const projects = new Map<string, Entry[]>()
  for (const entry of entries.values()) {
    if (entry.kind !== 'edits' || isLate(entry)) continue
    const list = projects.get(entry.projectId) ?? []
    if (list.length === BATCH || (!keepsNewEdits() && losesEdits(entry.adjustments))) continue
    if (!list.length) projects.set(entry.projectId, list)
    list.push(entry)
  }
  for (const [projectId, list] of projects) {
    if (JSON.stringify(list).length > KEEPALIVE_BYTES) continue
    // They stay in the browser as well, and are sent again if this does not arrive.
    void saveManyEdits(projectId, toSave(list), { keepalive: true }).then(
      () => {
        if (entries !== current) return
        // Another send may have started while this page was hidden.
        revision++
        settle(list)
      },
      () => {}
    )
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => entries.size && void sendNow())
  window.addEventListener('pagehide', sendWhileClosing)
}
