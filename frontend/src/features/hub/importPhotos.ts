import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import {
  beginUploads,
  completeUpload,
  type CompleteUploadResponse,
  initDirectUpload,
  initUpload,
  leaveUploads,
  putUpload,
  receivedBytes,
  type InitUploadPayload,
  type InitUploadResponse,
} from '../../shared/api/uploads'
import { fetchProcessingState } from '../../shared/api/processing'
import { describeUpload, type AboutPhoto } from '../../shared/api/moves'
import { folderOf, pathOf } from '../../shared/droppedFiles'
import { isRawFile, isVideoFile } from '../../shared/photoFiles'
import { mayCost, onMobileData } from '../../shared/mobileData'
import type { MobileDataReason } from '../../shared/offline'
import { askForUploads, DataGate, nextChange } from './dataGate'
import { checksumAt, placeOf } from '../../shared/windowFolder'
import { expectChanges } from '../../shared/hooks/useChanges'
import { t } from '../../shared/i18n'

const PARALLEL_UPLOADS = 3
const DONE_VISIBLE_MS = 8000
/**
 * How many photos are announced at once. A request for each would cost the server more time
 * than the photos themselves. The first ones are few, so that something can be seen soon.
 */
const FIRST_BATCH = 3
const LARGEST_BATCH = 24
/** They are read into memory for their checksums. */
const BATCH_BYTES = 100 * 1024 * 1024
/** How long to wait until a server that does not answer is asked again. */
const PROBE_MS = 5000
/** The server takes no more at once. Only a few are ever announced ahead. */
const MOST_LEFT = 200

/** Uploads that broke off. The next try goes on with the same photo instead of a second one. */
const begun = new WeakMap<File, { projectId?: string; init: InitUploadResponse }>()

/** The browser can only hash files as a whole, and videos would fill the memory. */
const MAX_HASHED_BYTES = 100 * 1024 * 1024

/** The SHA-256 of a file. Browsers offer it with HTTPS only, otherwise the file is sent. */
async function checksumOf(file: File): Promise<string | undefined> {
  if (file.size > MAX_HASHED_BYTES) return undefined
  try {
    const place = placeOf(file)
    if (place) return await checksumAt(place)
    if (!globalThis.crypto?.subtle) return undefined
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    // Too little memory, or the file cannot be read. The upload says so better.
    return undefined
  }
}

const infoOf = async (file: File): Promise<InitUploadPayload> => ({
  filename: file.name,
  sizeBytes: file.size,
  mimeType: file.type || 'application/octet-stream',
  folder: folderOf(file) || undefined,
  sha256: await checksumOf(file),
})

/** Resolves to whether the library already had the photo. */
async function uploadPhoto(
  file: File,
  projectId: string | undefined,
  onSent?: (bytes: number) => void,
  about?: () => Promise<AboutPhoto>,
  /** The upload has just begun, so the server has nothing of it yet. */
  fresh = false,
  signal?: AbortSignal
): Promise<boolean> {
  /** Resolves to how it ended, if the server finished it at once. */
  const send = async (init: InitUploadResponse, offset = 0) => {
    if (init.known) return undefined
    // What another app knows about it is told in between.
    const sent = await putUpload(
      init.assetId,
      file,
      init.uploadToken,
      onSent,
      offset,
      !about,
      signal
    )
    return sent?.status ? { status: sent.status, assetId: sent.assetId } : undefined
  }
  const begin = async () => {
    const info = await infoOf(file)
    const init = await (projectId ? initUpload(projectId, info) : initDirectUpload(info))
    begun.set(file, { projectId, init })
    return { init, end: await send(init) }
  }

  const earlier = begun.get(file)
  let init: InitUploadResponse
  let end: CompleteUploadResponse | undefined
  if (earlier && earlier.projectId === projectId) {
    init = earlier.init
    try {
      // Only what the server does not have yet is sent again.
      const offset = fresh || init.known ? 0 : await receivedBytes(init.assetId, init.uploadToken)
      end = await send(init, offset)
    } catch (error) {
      // The server does not know the upload any more.
      const { status: code } = error as { status?: number }
      if (code !== 403 && code !== 404) throw error
      ;({ init, end } = await begin())
    }
  } else {
    ;({ init, end } = await begin())
  }
  if (about) await describeUpload(init.assetId, await about())
  end ??= await completeUpload(init.assetId, init.uploadToken)
  begun.delete(file)
  expectChanges()
  // The second copy of a new file is merged into the first one, which may still be processed.
  return end?.status === 'DUPLICATE' || (end?.assetId ?? init.assetId) !== init.assetId
}

const isAbort = (error: unknown) => (error as Error | null)?.name === 'AbortError'

/**
 * Imports photos into the library, or also into a project. Resolves to the failed ones. The caller
 * has asked about mobile data, and closes the gate. While it is shut, the photos wait.
 */
export async function importPhotos(
  files: File[],
  {
    projectId,
    onProgress,
    onHalt,
    gate,
  }: {
    projectId?: string
    onProgress?: (done: number) => void
    /** Why it waits, or null as soon as it goes on. */
    onHalt?: (reason: MobileDataReason | null) => void
    gate?: DataGate
  } = {}
): Promise<File[]> {
  const failed: File[] = []
  // Take from the end without moving every remaining file on every upload.
  const waiting: File[] = []
  const raw: File[] = []
  for (let i = files.length - 1; i >= 0; i--) {
    const file = files[i]
    if (isRawFile(file.name)) raw.push(file)
    else waiting.push(file)
  }
  const take = () => waiting.pop() ?? raw.pop()
  let done = 0
  let halted = false

  /** Resolves when files may be sent. */
  const waitForGate = async () => {
    for (;;) {
      const isOpen = !gate || !mayCost()
      const change = isOpen ? null : nextChange()
      const reason = isOpen ? null : await gate.whyShut()
      if (halted !== (reason !== null)) onHalt?.(reason)
      halted = reason !== null
      if (!reason) return
      await change
    }
  }
  const uploadNext = async () => {
    for (let file = take(); file; file = take()) {
      await waitForGate()
      try {
        await uploadPhoto(file, projectId, undefined, undefined, false, gate?.signal)
      } catch (error) {
        if (isAbort(error) || (gate && mayCost() && (await gate.whyShut()))) {
          waiting.push(file)
          continue
        }
        console.error(`Failed to upload ${file.name}:`, error)
        failed.push(file)
      }
      done += 1
      onProgress?.(done)
    }
  }
  const stopWatching = onMobileData(() => {
    if (gate && mayCost()) void gate.whyShut().then((reason) => reason && gate.breakOff())
  })

  try {
    await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, uploadNext))
  } finally {
    stopWatching()
  }
  return failed
}

type Item = {
  file: File
  projectId?: string
  about?: () => Promise<AboutPhoto>
  folder: QueueFolder
  position: number
  state: 'waiting' | 'sending' | 'added' | 'known' | 'failed'
  /** The server knows about it, so it is also sent if the import is stopped. */
  announced?: boolean
  /** Announced just now, together with others. */
  fresh?: boolean
  sent: number
  reason?: string
}

/** Why an import stands still although photos wait. */
export type Halt = {
  /**
   * The user paused it, the server does not answer or takes no more photos, or it would go on with
   * mobile data that nobody has allowed.
   */
  by: 'user' | 'connection' | 'server' | 'data'
  reason?: string
  /** Only of `data`. */
  data?: MobileDataReason
}

export type ImportState = {
  /** Rises whenever photos are added. */
  round: number
  /** Also true while it stands still. */
  running: boolean
  halt: Halt | null
  total: number
  /** Photos that arrived. */
  done: number
  /** Those of them that the library already had. */
  known: number
  bytes: number
  bytesLeft: number
  percent: number
  /** Projects that get photos. */
  projects: string[]
  failed: { name: string; reason: string }[]
}

/** Keep new arrivals in order. Only reverse them once the earlier photos have been taken. */
class Waiting {
  private first: Item[] = []
  private later: Item[] = []

  append(item: Item) {
    this.later.push(item)
  }

  retry(item: Item) {
    this.first.push(item)
  }

  peek() {
    return this.first.at(-1) ?? this.later[0]
  }

  take() {
    if (!this.first.length) {
      this.first = this.later.reverse()
      this.later = []
    }
    this.first.pop()
  }

  next() {
    const first = this.first.slice(-SHOWN_NEXT).reverse()
    return first.concat(this.later.slice(0, SHOWN_NEXT - first.length))
  }
}

// Kept outside of the pages, so that the import goes on while others are open.
// There can be tens of thousands of photos, so nothing here looks at all of them again
// and again: they are counted when they change.
const items = new Set<Item>()
const sending = new Set<Item>()
const folders = new Map<string, QueueFolder>()
/** Announced photos and uploads that can be resumed after a failure or a pause. */
const outstanding = new Set<Item>()
let quick = new Waiting()
let slow = new Waiting()
/** Announced photos, the next one first. */
let ready: Item[] = []
let batchSize = FIRST_BATCH
let announcing: Promise<void> | null = null
const NONE = { waiting: 0, sending: 0, added: 0, known: 0, failed: 0 }
let counts = { ...NONE }
let bytes = 0
let sentBytes = 0
let halt: Halt | null = null
/** The account that the photos belong to. */
let owner: string | null = null
/** The server had no space for the last photos it was asked about. */
let noSpace = false
let client: QueryClient | null = null
const gate = new DataGate(() => bytes - sentBytes)
let watching: (() => void) | null = null
let state: ImportState | null = null
let workers = 0
/** Rises when an import is given up, whose workers may still wait for an answer. */
let team = 0
let round = 0
let hideTimer: ReturnType<typeof setTimeout> | undefined
let screenLock: Promise<WakeLockSentinel | undefined> | undefined
let awake = false
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const stopLeaving = (event: BeforeUnloadEvent) => event.preventDefault()

function lockScreen() {
  if (document.visibilityState !== 'visible') return
  screenLock = navigator.wakeLock?.request('screen').catch(() => undefined)
}

/** Phones stop the upload when the screen turns off. */
function keepAwake(needed: boolean) {
  if (awake === needed) return
  awake = needed
  if (needed) {
    // The system takes the lock back whenever another app is opened.
    document.addEventListener('visibilitychange', lockScreen)
    lockScreen()
    return
  }
  document.removeEventListener('visibilitychange', lockScreen)
  void screenLock?.then((lock) => lock?.release())
  screenLock = undefined
}

function setRunning(running: boolean) {
  if (running) window.addEventListener('beforeunload', stopLeaving)
  else window.removeEventListener('beforeunload', stopLeaving)
}

function folderFor(name: string) {
  let folder = folders.get(name)
  if (!folder) {
    folder = { name, total: 0, done: 0, failed: 0 }
    folders.set(name, folder)
  }
  return folder
}

function count(item: Item, sign: 1 | -1) {
  counts[item.state] += sign
  const { folder } = item
  if (item.state === 'added' || item.state === 'known') {
    folder.done += sign
    return
  }
  if (item.state === 'failed') folder.failed += sign
  else if (item.state === 'sending') {
    if (sign > 0) sending.add(item)
    else sending.delete(item)
  }
  // Individual uploads only get their ID after they have started sending.
  if (sign < 0) outstanding.delete(item)
  else if (item.state === 'sending' || begun.has(item.file)) outstanding.add(item)
}

function change(item: Item, next: Partial<Item>) {
  // It may belong to an import that was given up.
  if (!items.has(item)) return
  const changed = next.state !== undefined && next.state !== item.state
  if (changed) count(item, -1)
  if (next.sent !== undefined) sentBytes += next.sent - item.sent
  Object.assign(item, next)
  if (changed) count(item, 1)
}

function append(item: Item) {
  items.add(item)
  item.folder.total += 1
  bytes += item.file.size
  sentBytes += item.sent
  count(item, 1)
}

function setItems(next: Item[]) {
  items.clear()
  sending.clear()
  outstanding.clear()
  folders.clear()
  counts = { ...NONE }
  bytes = 0
  sentBytes = 0
  for (const item of next) {
    item.position = items.size
    item.folder = folderFor(item.folder.name)
    append(item)
  }
}

const PUBLISH_MS = 250
let publishedAt = 0
let publishTimer: ReturnType<typeof setTimeout> | undefined

/** Uploads report their progress many times a second. */
function publishSoon() {
  const wait = publishedAt + PUBLISH_MS - performance.now()
  if (wait <= 0) publish()
  else publishTimer ??= setTimeout(publish, wait)
}

function publish() {
  clearTimeout(publishTimer)
  publishTimer = undefined
  publishedAt = performance.now()
  const wasRunning = state?.running ?? false
  const failed = [...failures].filter((item) => items.has(item))
  state = items.size
    ? {
        round,
        running: counts.waiting + counts.sending > 0,
        halt,
        total: items.size,
        done: counts.added + counts.known,
        known: counts.known,
        bytes,
        bytesLeft: bytes - sentBytes,
        percent: bytes ? Math.floor((100 * sentBytes) / bytes) : 0,
        projects: [...projects],
        failed: failed.map(({ file, reason = '' }) => ({ name: pathOf(file), reason })),
      }
    : null
  const running = state?.running ?? false
  if (wasRunning !== running) setRunning(running)
  // Without an answer of the server, it goes on by itself. Otherwise somebody has to come back.
  keepAwake(running && (!halt || halt.by === 'connection'))
  if (wasRunning && state && !running) {
    void client?.invalidateQueries({ queryKey: ['projects'] })
    gate.close()
    hideSoon()
  }
  listeners.forEach((listener) => listener())
}

/** Somebody reads how it ended. */
let resultHeld = false

function hideSoon() {
  clearTimeout(hideTimer)
  if (resultHeld || !state || state.running || state.failed.length) return
  hideTimer = setTimeout(forgetImport, DONE_VISIBLE_MS)
}

/** A finished import is forgotten after some seconds, but not while its details are open. */
export function holdResult(held: boolean) {
  resultHeld = held
  hideSoon()
}

const failures = new Set<Item>()
const projects = new Set<string>()

// RAW files take many times longer, and their JPEGs show the same photos. So do videos.
const queueFor = ({ file }: Item) => (isRawFile(file.name) || isVideoFile(file.name) ? slow : quick)

function putBack(item: Item, last = false) {
  change(item, { state: 'waiting', sent: 0, announced: false, fresh: false })
  const queue = queueFor(item)
  if (last) queue.append(item)
  else queue.retry(item)
}

type Failure = { status?: number; message?: string }

/** Whether the server is there at all, or a single photo is the problem. */
async function serverAnswers(): Promise<boolean> {
  try {
    await fetchProcessingState()
    return true
  } catch (error) {
    const { status = 0 } = error as Failure
    return status > 0 && status < 500
  }
}

let probeTimer: ReturnType<typeof setTimeout> | undefined

function goOnOnceItAnswers() {
  clearTimeout(probeTimer)
  probeTimer = setTimeout(async () => {
    if (halt?.by !== 'connection') return
    if (!(await serverAnswers())) goOnOnceItAnswers()
    else if (!(await holdForData())) goOn()
  }, PROBE_MS)
}

const shutReason = async () => (mayCost() ? gate.whyShut() : null)

/**
 * Stops at once if the import would go on with mobile data that nobody has allowed. What was on its
 * way waits again, and goes on where it broke off. Resolves to whether it stands still because of that.
 */
async function holdForData(): Promise<boolean> {
  const mine = team
  const reason = await shutReason()
  if (!reason || mine !== team || !state?.running) return false
  // A pause of the user stays one, but does not use mobile data for the last photos either.
  if (halt?.by !== 'user') halt = { by: 'data', data: reason }
  gate.breakOff()
  publish()
  return true
}

/** The network or a setting has changed. */
async function lookAtData() {
  if (!state?.running) return
  if (!(await holdForData()) && halt?.by === 'data') goOn()
}

/**
 * Without this, thousands of photos would fail within seconds because the server is started
 * again, the disk is full or the login has ended.
 */
async function concernsAll(error: unknown): Promise<Halt | null> {
  const { status = 0, message } = error as Failure
  if (status === 401) return { by: 'server', reason: message }
  if (status && status < 500) return null
  const data = await shutReason()
  if (data) return { by: 'data', data }
  return (await serverAnswers()) ? null : { by: 'connection' }
}

/** Smaller ones may still fit, so the import only pauses if the next ones do not fit either. */
function sendLater(affected: Item[], reason?: string) {
  for (const item of affected) putBack(item, true)
  if (noSpace) halt ??= { by: 'server', reason }
  noSpace = !noSpace
}

async function handleError(error: unknown, affected: Item[], mine: number) {
  if (isAbort(error)) {
    if (mine !== team) return
    affected.reverse().forEach((item) => putBack(item))
    publish()
    return
  }
  const { status, message } = error as Failure
  if (status === 507) {
    if (mine !== team) return
    sendLater(affected, message)
    publish()
    return
  }
  const stop = await concernsAll(error)
  if (mine !== team) return
  if (stop) {
    // The last one is taken first again.
    affected.reverse().forEach((item) => putBack(item))
    // A pause of the user stays one.
    halt ??= stop
    if (halt.by === 'connection') goOnOnceItAnswers()
  } else {
    console.error(`Failed to upload ${affected.map(({ file }) => file.name).join(', ')}:`, error)
    const reason = error instanceof Error ? error.message : t('The upload failed')
    for (const item of affected) fail(item, reason)
  }
  publish()
}

function fail(item: Item, reason: string) {
  change(item, { state: 'failed', sent: 0, reason, announced: false, fresh: false })
  failures.add(item)
}

/** Those that go on with an earlier upload, or that more is known about, go their own way. */
const goesAlone = ({ file, about }: Item) => Boolean(about) || begun.has(file)

function takeBatch(): Item[] {
  const batch: Item[] = []
  let size = 0
  while (batch.length < batchSize) {
    const from = quick.peek() ? quick : slow
    const item = from.peek()
    if (!item) break
    const [first] = batch
    if (first && (size + item.file.size > BATCH_BYTES || first.projectId !== item.projectId)) break
    if (first && goesAlone(first) !== goesAlone(item)) break
    from.take()
    item.announced = true
    size += item.file.size
    batch.push(item)
  }
  batchSize = Math.min(2 * batchSize, LARGEST_BATCH)
  return batch
}

/** A single request that got lost must not fail all of its photos. */
async function beginBatch(infos: InitUploadPayload[], projectId?: string) {
  try {
    return await beginUploads(infos, projectId)
  } catch (error) {
    const { status = 0 } = error as Failure
    if (status && (status < 500 || status === 507)) throw error
    return beginUploads(infos, projectId)
  }
}

async function announce(mine: number) {
  const batch = takeBatch()
  if (!batch.length) return
  if (goesAlone(batch[0])) {
    ready.push(...batch)
    return
  }
  const { projectId } = batch[0]
  try {
    const infos = await Promise.all(batch.map(({ file }) => infoOf(file)))
    const answers = await beginBatch(infos, projectId)
    if (mine !== team) return
    const tooMuch = batch.filter((_, index) => answers[index].status === 507)
    batch.forEach((item, index) => {
      const { upload, existingId, error, status } = answers[index]
      if (upload) {
        begun.set(item.file, { projectId, init: upload })
        outstanding.add(item)
        item.fresh = true
        ready.push(item)
      } else if (existingId) change(item, { state: 'known', sent: item.file.size })
      else if (status !== 507) fail(item, error ?? t('The upload failed'))
    })
    if (answers.some(({ upload }) => upload)) noSpace = false
    if (tooMuch.length) sendLater(tooMuch, answers.find(({ status }) => status === 507)?.error)
    if (answers.some(({ existingId }) => existingId)) expectChanges()
    publishSoon()
  } catch (error) {
    await handleError(error, batch, mine)
  }
}

/** The next photo to send. Others are announced meanwhile, so that nobody waits for it. */
async function takeNext(mine: number): Promise<Item | undefined> {
  while (!halt && mine === team) {
    const more = quick.peek() || slow.peek()
    if (more && !announcing && ready.length < PARALLEL_UPLOADS)
      announcing = announce(mine).finally(() => {
        if (mine === team) announcing = null
      })
    const item = ready.shift()
    if (item || !announcing) return item
    await announcing
  }
}

async function work(mine: number) {
  for (let item = await takeNext(mine); item; item = await takeNext(mine)) {
    const current = item
    change(current, { state: 'sending' })
    try {
      const { file, projectId, about, fresh } = current
      const onSent = (sent: number) => {
        change(current, { sent: Math.min(sent, file.size) })
        publishSoon()
      }
      const known = await uploadPhoto(file, projectId, onSent, about, fresh, gate.signal)
      change(current, { state: known ? 'known' : 'added', sent: file.size })
      publishSoon()
    } catch (error) {
      await handleError(error, [current], mine)
    }
  }
}

function run(queryClient: QueryClient) {
  client = queryClient
  watching ??= onMobileData(() => void lookAtData())
  clearTimeout(hideTimer)
  publish()
  if (halt) return
  const mine = team
  for (; workers < PARALLEL_UPLOADS; workers += 1)
    void work(mine).finally(() => {
      if (mine !== team) return
      workers -= 1
      // The last ones may have arrived since it was last told.
      if (!workers) publish()
    })
}

/** Photos on their way still arrive. */
export function pauseImport() {
  if (!state?.running) return
  halt = { by: 'user' }
  publish()
}

export function resumeImport() {
  if (!mayCost()) return goOn()
  void shutReason().then(async (reason) => {
    if (!reason || (await gate.open())) goOn()
  }, console.error)
}

function goOn() {
  clearTimeout(probeTimer)
  halt = null
  if (client) run(client)
}

/** Leaves out what still waits. What arrived stays, and the few that are announced follow. */
export function stopImport() {
  clearTimeout(probeTimer)
  // These few wait for Wi-Fi as well.
  if (halt?.by !== 'data') halt = null
  quick = new Waiting()
  slow = new Waiting()
  setItems([...items].filter(({ state: at, announced }) => at !== 'waiting' || announced))
  if (client) run(client)
}

function add(added: File[] | MovedPhoto[], queryClient: QueryClient, projectId?: string) {
  if (!added.length) return
  round += 1
  // What is finished is not counted again.
  if (!state?.running) {
    setItems([...failures].sort(byPosition))
    projects.clear()
    batchSize = FIRST_BATCH
  }
  if (projectId) projects.add(projectId)
  for (const photo of added) {
    const file = 'file' in photo ? photo.file : photo
    const item: Item = {
      file,
      projectId,
      about: 'about' in photo ? photo.about : undefined,
      folder: folderFor(folderOf(file)),
      position: items.size,
      state: 'waiting',
      sent: 0,
    }
    append(item)
    queueFor(item).append(item)
  }
  // Only the user takes back a pause.
  if (halt?.by === 'server') halt = null
  run(queryClient)
}

/** Before files are added by hand: asks if they would cost mobile data. */
function ifAllowed(files: readonly File[], start: () => void) {
  if (!mayCost()) return start()
  void askForUploads(files).then((allowed) => {
    if (!allowed) return
    gate.add(allowed)
    // What waited because of mobile data goes on with it.
    if (halt?.by === 'data' && allowed.reason) halt = null
    start()
  }, console.error)
}

/** Imports photos in the background, after those that are already waiting. */
export const startImport = (files: File[], queryClient: QueryClient, projectId?: string) =>
  ifAllowed(files, () => add(files, queryClient, projectId))

export type MovedPhoto = { file: File; about: () => Promise<AboutPhoto> }

/** The same for photos of another app, with what it knows about them. */
export const startMove = (photos: MovedPhoto[], queryClient: QueryClient) =>
  ifAllowed(
    photos.map(({ file }) => file),
    () => add(photos, queryClient)
  )

export function retryImport(queryClient: QueryClient) {
  ifAllowed(
    [...failures].map(({ file }) => file),
    () => retryNow(queryClient)
  )
}

function retryNow(queryClient: QueryClient) {
  const again = [...failures].filter((item) => items.has(item))
  failures.clear()
  if (!state?.running) setItems(again)
  for (const item of again) {
    change(item, { state: 'waiting' })
    queueFor(item).append(item)
  }
  if (halt?.by === 'server') halt = null
  run(queryClient)
}

/**
 * Tells who is logged in. When a login ends by itself, the import waits for the next one of
 * the same account. Photos must not get into another one.
 */
export function setImportOwner(userId: string | null) {
  if (userId) {
    if (owner && owner !== userId) forgetImport()
    owner = userId
  } else if (state?.running && halt?.by !== 'user') {
    halt = { by: 'server', reason: t('You were logged out.') }
    publish()
  }
}

/** Stops the import, for example because the account is left. */
export function forgetImport() {
  clearTimeout(hideTimer)
  clearTimeout(probeTimer)
  halt = null
  noSpace = false
  quick = new Waiting()
  slow = new Waiting()
  failures.clear()
  projects.clear()
  ready = []
  announcing = null
  team += 1
  workers = 0
  gate.breakOff()
  gate.close()
  setItems([])
  publish()
}

const byPosition = (a: Item, b: Item) => a.position - b.position

/** Whether this page still sends the photo, for example after a long pause. */
export function isExpected(assetId: string) {
  if (!state?.running) return false
  for (const { file } of outstanding) if (begun.get(file)?.init.assetId === assetId) return true
  return false
}

/** Otherwise their places would say for ten minutes that they are being processed. */
function sayGoodbye() {
  const left: string[] = []
  for (const { file } of [...outstanding].sort(byPosition)) {
    const id = begun.get(file)?.init.assetId
    if (id) left.push(id)
    if (left.length === MOST_LEFT) break
  }
  if (left.length) void leaveUploads(left).catch(() => {})
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', sayGoodbye)

export const useImport = () => useSyncExternalStore(subscribe, () => state)

/** For large pages that only want to know whether photos arrive, not how many. */
export const useImporting = () => useSyncExternalStore(subscribe, () => state?.running ?? false)

/** Whether photos are on their way to this project. */
export const useImportingInto = (projectId?: string) =>
  useSyncExternalStore(
    subscribe,
    () => Boolean(projectId && state?.running) && projects.has(projectId!)
  )

export type QueueFolder = { name: string; total: number; done: number; failed: number }
export type ImportQueue = {
  /** Photos that are being sent. */
  now: { key: string; name: string; percent: number }[]
  /** What waits next, the first ones only. */
  next: string[]
  waiting: number
  folders: QueueFolder[]
}

const SHOWN_NEXT = 5

/** Take a snapshot of the folders and the few active photos in their original order. */
export function readQueue(): ImportQueue {
  const now = [...sending].sort(byPosition).map(({ file, folder, sent }) => {
    const { name, size } = file
    const percent = size ? Math.floor((100 * sent) / size) : 0
    return { key: `${folder.name}/${name}`, name, percent }
  })
  const next = [...ready, ...quick.next(), ...slow.next()]
  return {
    now,
    next: next.slice(0, SHOWN_NEXT).map(({ file }) => file.name),
    waiting: counts.waiting,
    folders: Array.from(folders.values(), (folder) => ({ ...folder })),
  }
}
