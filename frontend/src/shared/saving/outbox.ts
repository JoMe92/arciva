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
import { newId } from '../newId'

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
const STORAGE_KEY = 'arciva:unsaved:'
/** Every open page keeps its own changes, so that none removes those of another. */
const PAGE = newId()

let owner: string | null = null
/** Photos as the server sent them last, by photo and project. */
const known = new Map<string, Map<string, AssetListItem>>()
let entries = new Map<string, Entry>()
let state: OutboxState = { waiting: 0, sending: false, problem: null, savedAt: null }
let sending: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let failures = 0
let stored = true
/** Null if the browser keeps the changes. */
let keep: KeptChanges | null = null
/** What `keep` has got, by the same keys as `entries`. */
let written = new Map<string, Entry>()
let writing: Promise<void> | null = null
let opening: Promise<void> | null = null
/** What is still written for the account before. */
let finishing: Promise<void> | null = null
const listeners = new Set<() => void>()
const eventListeners = new Set<(event: OutboxEvent) => void>()

const keyOf = (kind: Entry['kind'], projectId: string, assetId: string) =>
  `${kind}/${projectId}/${assetId}`

export const subscribeOutbox = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const onOutboxEvent = (listener: (event: OutboxEvent) => void) => {
  eventListeners.add(listener)
  return () => void eventListeners.delete(listener)
}
export const outboxState = () => state

/** Changes from now on are based on these photos. */
export function noteServerPhotos(projectId: string, items: AssetListItem[]) {
  for (const item of items) {
    const projects = known.get(item.id)
    if (projects) projects.set(projectId, item)
    else known.set(item.id, new Map([[projectId, item]]))
  }
}
const knownPhoto = (projectId: string, assetId: string) => known.get(assetId)?.get(projectId)
const editsBase = (projectId: string, assetId: string): EditsBase | undefined => {
  const item = knownPhoto(projectId, assetId)
  const edits = item?.metadata_state?.edits?.quick_fix as Adjustments | null | undefined
  return item && { adjustments: edits ?? null, turn: item.turn ?? 0 }
}
const flagOf = ({ picked, rejected }: Marks): ServerMarks['flag'] =>
  rejected ? 'rejected' : picked ? 'picked' : 'none'
const isOnPhone = (projectId: string, assetId: string) =>
  knownPhoto(projectId, assetId)?.on_phone && { onPhone: true }
const marksBase = (projectId: string, assetId: string): ServerMarks | undefined => {
  const item = knownPhoto(projectId, assetId)
  return (
    item && {
      rating: item.rating ?? 0,
      color_label: item.color_label ?? 'None',
      flag: flagOf(item),
    }
  )
}

const tell = (event: OutboxEvent) => eventListeners.forEach((listener) => listener(event))

/** Closing the page only loses something if the browser could not keep it. */
const stopLeaving = (event: BeforeUnloadEvent) => {
  if (!stored) event.preventDefault()
}

function publish(patch: Partial<OutboxState> = {}) {
  const waiting = new Set([...entries.values()].map((entry) => entry.assetId)).size
  const next = { ...state, ...patch, waiting }
  const same = (Object.keys(next) as (keyof OutboxState)[]).every((key) => next[key] === state[key])
  if (same) return
  if (waiting && !state.waiting) window.addEventListener('beforeunload', stopLeaving)
  if (!waiting && state.waiting) window.removeEventListener('beforeunload', stopLeaving)
  state = next
  listeners.forEach((listener) => listener())
}

let storing: ReturnType<typeof setTimeout> | undefined

function store() {
  clearTimeout(storing)
  storing = undefined
  if (!owner) return
  if (keep) writing ??= storeInApp()
  else storeInBrowser(owner)
}

function storeInBrowser(user: string, waiting = entries, page = PAGE) {
  const key = `${STORAGE_KEY}${user}:${page}`
  try {
    if (waiting.size) localStorage.setItem(key, JSON.stringify([...waiting.values()]))
    else localStorage.removeItem(key)
    stored = true
  } catch {
    // Full, or switched off. Then the page asks before it is closed.
    stored = false
  }
}

const difference = (next: Map<string, Entry>, before: Map<string, Entry>) => ({
  changed: [...next].filter(([key, entry]) => before.get(key) !== entry).map(([, entry]) => entry),
  removed: [...before].filter(([key]) => !next.has(key)).map(([, entry]) => entry),
})

/** Writes what is different, until nothing is. */
async function storeInApp() {
  try {
    for (;;) {
      await opening
      const app = keep
      const user = owner
      if (!app || !user) return
      const { changed, removed } = difference(entries, written)
      if (!changed.length && !removed.length) return
      const next = new Map(entries)
      try {
        await app.save(changed, removed)
        if (keep !== app) continue
        written = next
        // From an attempt that failed.
        localStorage.removeItem(`${STORAGE_KEY}${user}:${PAGE}`)
        stored = true
      } catch (error) {
        console.error('The app could not keep a change', error)
        if (keep !== app) continue
        // The next start brings it into the app.
        storeInBrowser(user)
        return
      }
    }
  } finally {
    writing = null
  }
}

/**
 * The session has ended, maybe while a change was being written. What came after it is still
 * written for its account.
 */
async function finishWriting(app: KeptChanges, user: string) {
  const [waiting, before, now] = [entries, written, writing]
  await now
  // `written` may be behind. Written twice, a change is still the same.
  const { changed, removed } = difference(waiting, before)
  if (!changed.length && !removed.length) return
  try {
    await app.save(changed, removed)
  } catch (error) {
    console.error('The app could not keep a change', error)
    storeInBrowser(user, waiting)
  }
}

/**
 * After something was sent. All that waits is written at once, which takes long for
 * thousands of photos. Sent twice, a change is still the same.
 */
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

/** What this account left behind in the browser. Several pages can have changed the same photo. */
function readBrowser(user: string): { found: Map<string, Entry>; keys: string[] } {
  const found = new Map<string, Entry>()
  const keys: string[] = []
  try {
    keys.push(
      ...Object.keys(localStorage).filter((key) => key.startsWith(`${STORAGE_KEY}${user}:`))
    )
    for (const key of keys)
      for (const entry of JSON.parse(localStorage.getItem(key) ?? '[]') as Entry[]) {
        const id = keyOf(entry.kind, entry.projectId, entry.assetId)
        const other = found.get(id)
        found.set(id, { ...(other ? together(other, entry) : entry), restored: true })
      }
  } catch (error) {
    console.error('Earlier changes could not be read', error)
  }
  return { found, keys }
}

const forget = (keys: string[]) => keys.forEach((key) => localStorage.removeItem(key))

/** Everything that waits is in the file of the app from now on. */
async function openInApp(app: KeptChanges, user: string) {
  // It may be the same account again.
  await finishing
  const { found, keys } = readBrowser(user)
  let kept: Entry[]
  try {
    kept = await app.open([...found.values()])
  } catch (error) {
    // The browser still has its own, and keeps the next ones as well.
    console.error('The app could not read the changes that wait', error)
    if (owner !== user) return
    keep = null
    kept = [...found.values()]
  }
  if (owner !== user) return
  const early = entries
  entries = new Map(
    kept.map((entry) => [
      keyOf(entry.kind, entry.projectId, entry.assetId),
      { ...entry, restored: true },
    ])
  )
  if (keep) written = new Map(entries)
  for (const entry of early.values()) add(entry)
  if (!keep) storeInBrowser(user)
  forget(keys.filter((key) => keep || key !== `${STORAGE_KEY}${user}:${PAGE}`))
}

/**
 * The account the changes belong to. What it left behind is sent now. With `app`, they are ready
 * only when this is done.
 */
export async function openOutbox(user: string | null, app: KeptChanges | null = null) {
  if (user === owner) return opening ?? undefined
  clearTimeout(timer)
  // The file is not read yet, so nobody knows what these belong to.
  if (owner && keep && opening && entries.size) storeInBrowser(owner, entries, `${PAGE}-early`)
  if (owner && keep && !opening) {
    const work: Promise<void> = Promise.all([finishing, finishWriting(keep, owner)]).then(() => {
      if (finishing === work) finishing = null
    })
    finishing = work
  }
  owner = user
  keep = user ? app : null
  written = new Map()
  entries = new Map()
  opening = null
  if (user && keep) {
    const work = openInApp(keep, user)
    opening = work
    known.clear()
    failures = 0
    await work
    if (opening === work) opening = null
    if (owner !== user) return
    store()
  } else {
    if (user) {
      const { found, keys } = readBrowser(user)
      entries = found
      forget(keys)
    }
    store()
    known.clear()
    failures = 0
  }
  publish({ problem: null, savedAt: null })
  if (entries.size) void sendNow()
  if (!user && finishing) await finishing
}

/** Before Android replaces the page. A server may be unreachable for the whole switch. */
export async function keepBeforeSwitch() {
  await opening
  await finishing
  store()
  await writing
  if (!stored && entries.size) throw new Error(t('Could not save your changes on this phone.'))
}

/** Before a library of this account opens: whatever belongs to another one stops first. */
export const leaveOutbox = async (next: string) => {
  if (owner !== null && owner !== next) await openOutbox(null)
}

/** Together with an earlier change of the same photo, which says what both are based on. */
function add(entry: Entry) {
  const key = keyOf(entry.kind, entry.projectId, entry.assetId)
  const earlier = entries.get(key)
  entries.set(key, earlier ? together(earlier, entry) : entry)
}

/** A photo has another ID now. Nothing is written or sent for the old one any more. */
export function renamePhoto(from: string, to: string) {
  const projects = known.get(from)
  known.delete(from)
  projects?.forEach((item, projectId) => {
    if (!knownPhoto(projectId, to)) noteServerPhotos(projectId, [{ ...item, id: to }])
  })
  const old: [string, Entry][] = []
  entries.forEach((entry, key) => entry.assetId === from && old.push([key, entry]))
  if (!old.length) return
  for (const [key, entry] of old) {
    entries.delete(key)
    add({ ...entry, assetId: to })
  }
  store()
  publish()
}

function schedule(delay: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void sendNow(), delay)
}

const phones = () => [...entries.values()].filter(({ onPhone }) => onPhone)
const hasPhones = () => phones().length > 0
/** While the server does not answer, the next attempt is already planned. */
const isStuck = () => (state.problem === 'offline' || state.problem === 'server') && !hasPhones()

/** The library of the phone takes edits of its photos in any case. */
const isTooNew = (entry: Entry) =>
  entry.kind === 'edits' && !entry.onPhone && losesEdits(entry.adjustments)

export function queueEdits(projectId: string, edits: Record<string, Adjustments>) {
  const at = Date.now()
  for (const [assetId, adjustments] of Object.entries(edits)) {
    const key = keyOf('edits', projectId, assetId)
    const earlier = entries.get(key)
    const base = earlier?.kind === 'edits' ? earlier.base : editsBase(projectId, assetId)
    const onPhone = isOnPhone(projectId, assetId)
    entries.set(key, { kind: 'edits', projectId, assetId, at, adjustments, base, ...onPhone })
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
    entries.set(key, { kind: 'marks', projectId, assetId, at, marks: next, base, ...onPhone })
  }
  store()
  publish()
  if (!isStuck()) void sendNow()
}

export function waitingEdits(projectId: string, assetId: string): Adjustments | null {
  const entry = entries.get(keyOf('edits', projectId, assetId))
  return entry?.kind === 'edits' ? entry.adjustments : null
}
export function waitingMarks(projectId: string, assetId: string): Marks | null {
  const entry = entries.get(keyOf('marks', projectId, assetId))
  return entry?.kind === 'marks' ? entry.marks : null
}
export const hasWaitingMarks = (projectId: string) =>
  [...entries.values()].some((entry) => entry.kind === 'marks' && entry.projectId === projectId)

/** Removes what was sent, unless it was changed again in the meantime. */
function settle(sent: Entry[]) {
  for (const entry of sent) {
    const key = keyOf(entry.kind, entry.projectId, entry.assetId)
    const newer = entries.get(key)
    if (newer === entry) entries.delete(key)
    // It is based on what the server has got now.
    else if (newer?.kind === 'edits' && entry.kind === 'edits' && newer.base)
      entries.set(key, { ...newer, base: { ...newer.base, adjustments: entry.adjustments } })
    else if (newer?.kind === 'marks' && entry.kind === 'marks' && newer.base)
      entries.set(key, {
        ...newer,
        base: { ...newer.base, ...marksNow(entry.marks, newer.base) },
      })
  }
  storeSoon()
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

const isLate = (entry: Entry) =>
  Boolean(entry.base && (entry.restored || Date.now() - entry.at > LATE_MS))

/** The oldest changes that fit into one request. Edits go first, see `ageSeconds`. */
function nextBundle(waits: (entry: Entry) => boolean): Bundle | null {
  // Those of the phone do not wait for a connection.
  const here = phones()
  const all = here.length ? here : [...entries.values()].filter((entry) => !waits(entry))
  const late = all.filter(isLate)
  if (late.length) {
    // Edits and marks of a photo go together, as the server takes each photo once.
    const photos = new Set<string>()
    const list = late.filter((entry) => {
      const photo = `${entry.projectId}/${entry.assetId}`
      if (photos.size < MAX_CHANGES) photos.add(photo)
      return photos.has(photo)
    })
    return { projectId: list[0].projectId, list, late: true }
  }
  const edits = all.filter((entry) => entry.kind === 'edits')
  const [first] = edits.length ? edits : all
  if (!first) return null
  const value = first.kind === 'marks' ? JSON.stringify(first.marks) : ''
  const list = all
    .filter(
      (entry) =>
        entry.kind === first.kind &&
        entry.projectId === first.projectId &&
        (entry.kind === 'edits' || JSON.stringify(entry.marks) === value)
    )
    .slice(0, BATCH)
  return { projectId: first.projectId, list }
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
  const photos = new Map<string, PhotoChange>()
  for (const entry of list) {
    const key = `${entry.projectId}/${entry.assetId}`
    photos.set(key, { ...photos.get(key), ...changeOf(entry) })
  }
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const device = isNative() ? t('Phone') : t('Browser')
  const answer = await sendDeviceChanges(device, [...photos.values()], { signal })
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
    settle(list)
    tell({ type: 'saved', projectId, items: answer.items })
    return
  }
  const answer = await saveManyEdits(projectId, toSave(list), { signal })
  settle(list)
  if (answer.items.length) tell({ type: 'saved', projectId, items: answer.items })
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

const isAnyTooNew = () => !keepsNewEdits() && [...entries.values()].some(isTooNew)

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
  const attempts: Bundle[] = []
  let keeps: Keeps | null = null
  /** Not sent for the sake of an older server. This attempt leaves them alone, whatever they are. */
  const refused = new Set<Entry>()
  const waits = (entry: Entry) => !keepsNewEdits() && (isTooNew(entry) || refused.has(entry))
  for (;;) {
    // Edits can come while others are sent.
    if (!keeps && isAnyTooNew()) {
      keeps = await askServerForEdits()
      if (owner !== user) return
    }
    const bundle = attempts.shift() ?? nextBundle(waits)
    if (!bundle) {
      if (keeps && [...entries.values()].some(waits)) waitForUpdate(keeps, waits)
      return
    }
    // A local library asks this itself, as it also knows changes that need no server.
    if (user && !keep && !isConfirmed(user)) {
      const session = await sessionOf(user)
      if (owner !== user) return
      if (session === 'other' || session === 'unknown') return pause(session === 'other' ? 503 : 0)
    }
    try {
      await send(bundle)
      if (owner !== user) return
      failures = 0
      publish({ problem: keeps && !keeps.answer ? state.problem : null, savedAt: Date.now() })
    } catch (error) {
      if (owner !== user) return
      if (isOldServerError(error)) {
        const { list } = bundle
        const edits = list.filter(({ kind }) => kind === 'edits')
        const isExpected = edits.some((entry) => isTooNew({ ...entry, onPhone: undefined }))
        for (const entry of list) {
          const key = keyOf(entry.kind, entry.projectId, entry.assetId)
          if (entries.get(key) !== entry) continue
          // The server has these photos by now, so the library has passed them on.
          const next = { ...entry, onPhone: undefined }
          entries.set(key, next)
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
  publish({ sending: true })
  sending = sendAll().finally(() => {
    sending = null
    publish({ sending: false, ...(entries.size ? {} : { problem: null }) })
  })
  await sending
  return !entries.size
}

/** The browser still finishes these requests when the page is gone. */
function sendWhileClosing() {
  if (storing !== undefined) store()
  if (!owner || sending || !isConfirmed(owner)) return
  const edits = [...entries.values()].filter(
    (entry) =>
      entry.kind === 'edits' &&
      !isLate(entry) &&
      (keepsNewEdits() || !losesEdits(entry.adjustments))
  )
  const projects = new Set(edits.map((entry) => entry.projectId))
  for (const projectId of projects) {
    const list = edits.filter((entry) => entry.projectId === projectId).slice(0, BATCH)
    if (JSON.stringify(list).length > KEEPALIVE_BYTES) continue
    // They stay in the browser as well, and are sent again if this does not arrive.
    void saveManyEdits(projectId, toSave(list), { keepalive: true }).then(
      () => settle(list),
      () => {}
    )
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => entries.size && void sendNow())
  window.addEventListener('pagehide', sendWhileClosing)
}
