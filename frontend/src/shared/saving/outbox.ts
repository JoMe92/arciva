import { saveManyEdits, updateAssetInteractions, type AssetListItem } from '../api/assets'
import type { ColorLabelValue } from '../api/assets'
import {
  MAX_CHANGES,
  sendDeviceChanges,
  type PhotoChange,
  type ServerMarks,
} from '../api/deviceChanges'
import { expectChanges } from '../hooks/useChanges'
import { isNative } from '../native'
import { t } from '../i18n'

/**
 * Edits, stars, labels and picks on their way to the server.
 *
 * They are kept in the browser until the server has confirmed them. So nothing is lost
 * without a connection, or when the page is closed right after a change.
 *
 * Changes that arrive late say what they were based on, so that the server can merge them with
 * those of other devices.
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
type Entry = {
  projectId: string
  assetId: string
  /** When it was changed last. */
  at: number
  /** From an earlier visit, so another device may have been faster. */
  restored?: boolean
} & (
  | { kind: 'edits'; adjustments: Adjustments; base?: EditsBase }
  | { kind: 'marks'; marks: Marks; base?: ServerMarks }
)

export type SaveProblem = 'offline' | 'server'
export type OutboxState = {
  /** Photos whose changes are not on the server yet. */
  waiting: number
  sending: boolean
  problem: SaveProblem | null
  /** When something was saved last. */
  savedAt: number | null
}
export type OutboxEvent =
  | { type: 'saved'; projectId: string; items: AssetListItem[] }
  | { type: 'refused'; projectId: string; assetIds: string[]; reason: string }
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
const PAGE = Math.random().toString(36).slice(2)

let owner: string | null = null
/** Photos as the server sent them last, by project and photo. */
const known = new Map<string, AssetListItem>()
let entries = new Map<string, Entry>()
let state: OutboxState = { waiting: 0, sending: false, problem: null, savedAt: null }
let sending: Promise<void> | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let failures = 0
let stored = true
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
  for (const item of items) known.set(`${projectId}/${item.id}`, item)
}
const editsBase = (projectId: string, assetId: string): EditsBase | undefined => {
  const item = known.get(`${projectId}/${assetId}`)
  const edits = item?.metadata_state?.edits?.quick_fix as Adjustments | null | undefined
  return item && { adjustments: edits ?? null, turn: item.turn ?? 0 }
}
const flagOf = ({ picked, rejected }: Marks): ServerMarks['flag'] =>
  rejected ? 'rejected' : picked ? 'picked' : 'none'
const marksBase = (projectId: string, assetId: string): ServerMarks | undefined => {
  const item = known.get(`${projectId}/${assetId}`)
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
  const key = `${STORAGE_KEY}${owner}:${PAGE}`
  try {
    if (entries.size) localStorage.setItem(key, JSON.stringify([...entries.values()]))
    else localStorage.removeItem(key)
    stored = true
  } catch {
    // Full, or switched off. Then the page asks before it is closed.
    stored = false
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

/** What this account left behind on this device, the newest state of every photo. */
function takeOver(user: string): Map<string, Entry> {
  const found = new Map<string, Entry>()
  try {
    const keys = Object.keys(localStorage).filter((key) => key.startsWith(`${STORAGE_KEY}${user}:`))
    for (const key of keys) {
      for (const entry of JSON.parse(localStorage.getItem(key) ?? '[]') as Entry[]) {
        const id = keyOf(entry.kind, entry.projectId, entry.assetId)
        if ((found.get(id)?.at ?? 0) <= entry.at) found.set(id, { ...entry, restored: true })
      }
      localStorage.removeItem(key)
    }
  } catch (error) {
    console.error('Earlier changes could not be read', error)
  }
  return found
}

/** The account the changes belong to. What it left behind is sent now. */
export function openOutbox(user: string | null) {
  if (user === owner) return
  clearTimeout(timer)
  owner = user
  entries = user ? takeOver(user) : new Map()
  store()
  known.clear()
  failures = 0
  publish({ problem: null, savedAt: null })
  if (entries.size) void sendNow()
}

function schedule(delay: number) {
  clearTimeout(timer)
  timer = setTimeout(() => void sendNow(), delay)
}

export function queueEdits(projectId: string, edits: Record<string, Adjustments>) {
  const at = Date.now()
  for (const [assetId, adjustments] of Object.entries(edits)) {
    const key = keyOf('edits', projectId, assetId)
    const earlier = entries.get(key)
    const base = earlier?.kind === 'edits' ? earlier.base : editsBase(projectId, assetId)
    entries.set(key, { kind: 'edits', projectId, assetId, at, adjustments, base })
  }
  store()
  publish()
  // While the server does not answer, the next attempt is already planned.
  if (!state.problem) schedule(PAUSE_MS)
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
    entries.set(key, { kind: 'marks', projectId, assetId, at, marks: next, base })
  }
  store()
  publish()
  if (!state.problem) void sendNow()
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
    else if (newer?.kind === 'edits' && entry.kind === 'edits')
      newer.base &&= { ...newer.base, adjustments: entry.adjustments }
    else if (newer?.kind === 'marks' && entry.kind === 'marks')
      newer.base &&= { ...newer.base, ...marksNow(entry.marks, newer.base) }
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
function nextBundle(): Bundle | null {
  const all = [...entries.values()]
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

async function sendLate(list: Entry[]) {
  const photos = new Map<string, PhotoChange>()
  for (const entry of list) {
    const key = `${entry.projectId}/${entry.assetId}`
    const photo = photos.get(key) ?? { project_id: entry.projectId, asset_id: entry.assetId }
    photos.set(key, photo)
    const changed_at = new Date(entry.at).toISOString()
    if (entry.kind === 'edits')
      photo.edits = {
        changed_at,
        base: entry.base?.adjustments ?? null,
        now: entry.adjustments,
        turn: entry.base?.turn ?? 0,
      }
    else {
      const base = entry.base ?? {}
      photo.marks = { changed_at, base, now: marksNow(entry.marks, base) }
    }
  }
  const signal = AbortSignal.timeout(TIMEOUT_MS)
  const device = isNative() ? t('Phone') : t('Browser')
  const answer = await sendDeviceChanges(device, [...photos.values()], { signal })
  settle(list)
  const results = new Map<string, { merged: string[]; gone: string[]; incomplete: string[] }>()
  for (const { project_id, asset_id, result, version } of answer) {
    const project = results.get(project_id) ?? { merged: [], gone: [], incomplete: [] }
    results.set(project_id, project)
    if (result === 'gone') project.gone.push(asset_id)
    else if (result === 'images_missing') project.incomplete.push(asset_id)
    else if (version) project.merged.push(asset_id)
  }
  for (const [projectId, { merged, gone, incomplete }] of results) {
    const refused = (assetIds: string[], reason: string) =>
      assetIds.length && tell({ type: 'refused', projectId, assetIds, reason })
    refused(gone, t('The photo is no longer in this project.'))
    refused(incomplete, t('A file of these edits is missing.'))
    if (merged.length) tell({ type: 'merged', projectId, assetIds: merged })
    // Its photos come with the next question for changes.
    tell({ type: 'saved', projectId, items: [] })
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

async function sendAll() {
  const user = owner
  const attempts: Bundle[] = []
  for (;;) {
    const bundle = attempts.shift() ?? nextBundle()
    if (!bundle) return
    try {
      await send(bundle)
      if (owner !== user) return
      failures = 0
      publish({ problem: null, savedAt: Date.now() })
    } catch (error) {
      if (owner !== user) return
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

/** Sends everything that waits. Returns whether nothing is left. */
export async function sendNow(): Promise<boolean> {
  clearTimeout(timer)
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
  if (!owner || sending) return
  const edits = [...entries.values()].filter((entry) => entry.kind === 'edits' && !isLate(entry))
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
