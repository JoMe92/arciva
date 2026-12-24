import { saveManyEdits, updateAssetInteractions, type AssetListItem } from '../api/assets'
import type { ColorLabelValue } from '../api/assets'

/**
 * Edits, stars, labels and picks on their way to the server.
 *
 * They are kept in the browser until the server has confirmed them. So nothing is lost
 * without a connection, or when the page is closed right after a change.
 */

export type Marks = {
  rating?: number
  colorLabel?: ColorLabelValue
  picked?: boolean
  rejected?: boolean
}
type Adjustments = Record<string, unknown>
type Entry = {
  projectId: string
  assetId: string
  /** When it was changed last. */
  at: number
  /** From an earlier visit, so another device may have been faster. */
  restored?: boolean
} & ({ kind: 'edits'; adjustments: Adjustments } | { kind: 'marks'; marks: Marks })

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

const PAUSE_MS = 800
const RETRY_MS = [2000, 5000, 15_000, 30_000, 60_000]
const BATCH = 50
const TIMEOUT_MS = 60_000
/** Browsers send no more than 64 KB for a page that is being closed. */
const KEEPALIVE_BYTES = 60_000
const STORAGE_KEY = 'arciva:unsaved:'
/** Every open page keeps its own changes, so that none removes those of another. */
const PAGE = Math.random().toString(36).slice(2)

let owner: string | null = null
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

function store() {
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
    entries.set(keyOf('edits', projectId, assetId), {
      kind: 'edits',
      projectId,
      assetId,
      at,
      adjustments,
    })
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
    entries.set(key, { kind: 'marks', projectId, assetId, at, marks: next })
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
    if (entries.get(key) === entry) entries.delete(key)
  }
  store()
}

type Bundle = { projectId: string; list: Entry[] }

/** The oldest changes that fit into one request. Edits go first, see `ageSeconds`. */
function nextBundle(): Bundle | null {
  const all = [...entries.values()]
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

async function send({ projectId, list }: Bundle) {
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
      const { projectId, list } = bundle
      if (list.length > 1) {
        // One of them may be at fault, so each gets its own chance.
        attempts.push(...list.map((entry) => ({ projectId, list: [entry] })))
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
  if (!owner || sending) return
  const edits = [...entries.values()].filter((entry) => entry.kind === 'edits')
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
