import { useSyncExternalStore } from 'react'
import type { QueryClient } from '@tanstack/react-query'
import {
  completeUpload,
  initDirectUpload,
  initUpload,
  putUpload,
  receivedBytes,
  type InitUploadResponse,
} from '../../shared/api/uploads'
import { describeUpload, type AboutPhoto } from '../../shared/api/moves'
import { folderOf } from '../../shared/droppedFiles'
import { isRawFile, isVideoFile } from '../../shared/photoFiles'
import { expectChanges } from '../../shared/hooks/useChanges'

const PARALLEL_UPLOADS = 3
const DONE_VISIBLE_MS = 8000

/** Uploads that broke off. The next try goes on with the same photo instead of a second one. */
const begun = new WeakMap<File, { projectId?: string; init: InitUploadResponse }>()

/** The browser can only hash files as a whole, and videos would fill the memory. */
const MAX_HASHED_BYTES = 100 * 1024 * 1024

/** The SHA-256 of a file. Browsers offer it with HTTPS only, otherwise the file is sent. */
async function checksumOf(file: File): Promise<string | undefined> {
  if (!globalThis.crypto?.subtle || file.size > MAX_HASHED_BYTES) return undefined
  try {
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    // Too little memory, or the file cannot be read. The upload says so better.
    return undefined
  }
}

/** Resolves to whether the library already had the photo. */
async function uploadPhoto(
  file: File,
  projectId: string | undefined,
  onSent?: (bytes: number) => void,
  about?: () => Promise<AboutPhoto>
): Promise<boolean> {
  const send = async (init: InitUploadResponse, offset = 0) => {
    if (!init.known) await putUpload(init.assetId, file, init.uploadToken, onSent, offset)
  }
  const begin = async () => {
    const info = {
      filename: file.name,
      sizeBytes: file.size,
      mimeType: file.type || 'application/octet-stream',
      folder: folderOf(file) || undefined,
      sha256: await checksumOf(file),
    }
    const init = await (projectId ? initUpload(projectId, info) : initDirectUpload(info))
    begun.set(file, { projectId, init })
    await send(init)
    return init
  }

  const earlier = begun.get(file)
  let init: InitUploadResponse
  if (earlier && earlier.projectId === projectId) {
    init = earlier.init
    try {
      // Only what the server does not have yet is sent again.
      await send(init, init.known ? 0 : await receivedBytes(init.assetId, init.uploadToken))
    } catch (error) {
      // The server was started again and does not know the upload any more.
      const { status } = error as { status?: number }
      if (status !== 403 && status !== 404) throw error
      init = await begin()
    }
  } else {
    init = await begin()
  }
  if (about) await describeUpload(init.assetId, await about())
  const done = await completeUpload(init.assetId, init.uploadToken)
  begun.delete(file)
  expectChanges()
  return done?.status === 'DUPLICATE'
}

/** Imports photos into the library, or also into a project. Resolves to the failed ones. */
export async function importPhotos(
  files: File[],
  { projectId, onProgress }: { projectId?: string; onProgress?: (done: number) => void } = {}
): Promise<File[]> {
  const failed: File[] = []
  const waiting = [
    ...files.filter(({ name }) => !isRawFile(name)),
    ...files.filter(({ name }) => isRawFile(name)),
  ]
  let done = 0

  const uploadNext = async () => {
    for (let file = waiting.shift(); file; file = waiting.shift()) {
      try {
        await uploadPhoto(file, projectId)
      } catch (error) {
        console.error(`Failed to upload ${file.name}:`, error)
        failed.push(file)
      }
      done += 1
      onProgress?.(done)
    }
  }

  await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, uploadNext))
  return failed
}

type Item = {
  file: File
  projectId?: string
  about?: () => Promise<AboutPhoto>
  state: 'waiting' | 'sending' | 'added' | 'known' | 'failed'
  sent: number
  reason?: string
}

export type ImportState = {
  /** Rises whenever photos are added. */
  round: number
  running: boolean
  total: number
  /** Photos that arrived. */
  done: number
  /** Those of them that the library already had. */
  known: number
  percent: number
  failed: { name: string; reason: string }[]
}

// Kept outside of the pages, so that the import goes on while others are open.
let items: Item[] = []
let client: QueryClient | null = null
let state: ImportState | null = null
let workers = 0
let round = 0
let hideTimer: ReturnType<typeof setTimeout> | undefined
let screenLock: Promise<WakeLockSentinel | undefined> | undefined
const listeners = new Set<() => void>()

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const stopLeaving = (event: BeforeUnloadEvent) => event.preventDefault()

/** Phones stop the upload when the screen turns off. */
function keepAwake() {
  if (document.visibilityState !== 'visible' || !state?.running) return
  screenLock = navigator.wakeLock?.request('screen').catch(() => undefined)
}

function setRunning(running: boolean) {
  if (running) {
    window.addEventListener('beforeunload', stopLeaving)
    // The system takes the lock back whenever another app is opened.
    document.addEventListener('visibilitychange', keepAwake)
    keepAwake()
    return
  }
  window.removeEventListener('beforeunload', stopLeaving)
  document.removeEventListener('visibilitychange', keepAwake)
  void screenLock?.then((lock) => lock?.release())
  screenLock = undefined
}

function publish() {
  const count = (...states: Item['state'][]) =>
    items.filter((item) => states.includes(item.state)).length
  const size = items.reduce((sum, { file }) => sum + file.size, 0)
  const sent = items.reduce((sum, item) => sum + item.sent, 0)
  const next: ImportState | null = items.length
    ? {
        round,
        running: count('waiting', 'sending') > 0,
        total: items.length,
        done: count('added', 'known'),
        known: count('known'),
        percent: size ? Math.floor((100 * sent) / size) : 0,
        failed: items.flatMap(({ file, state: at, reason = '' }) =>
          at === 'failed' ? { name: file.name, reason } : []
        ),
      }
    : null
  const wasRunning = state?.running ?? false
  // Uploads report their progress many times a second.
  if (
    next &&
    state &&
    next.round === state.round &&
    next.running === state.running &&
    next.total === state.total &&
    next.done === state.done &&
    next.percent === state.percent &&
    next.failed.length === state.failed.length
  )
    return
  state = next
  if (wasRunning !== (next?.running ?? false)) setRunning(!wasRunning)
  if (wasRunning && next && !next.running) {
    void client?.invalidateQueries({ queryKey: ['projects'] })
    if (!next.failed.length) hideTimer = setTimeout(forgetImport, DONE_VISIBLE_MS)
  }
  listeners.forEach((listener) => listener())
}

const isSlow = (name: string) => isRawFile(name) || isVideoFile(name)

async function work() {
  for (;;) {
    // RAW files take many times longer, and their JPEGs show the same photos. So do videos.
    const item =
      items.find(({ state: at, file }) => at === 'waiting' && !isSlow(file.name)) ??
      items.find(({ state: at }) => at === 'waiting')
    if (!item || !client) return
    item.state = 'sending'
    try {
      const onSent = (bytes: number) => {
        item.sent = Math.min(bytes, item.file.size)
        publish()
      }
      const known = await uploadPhoto(item.file, item.projectId, onSent, item.about)
      item.state = known ? 'known' : 'added'
      item.sent = item.file.size
    } catch (error) {
      console.error(`Failed to upload ${item.file.name}:`, error)
      item.state = 'failed'
      item.sent = 0
      item.reason = error instanceof Error ? error.message : 'The upload failed'
    }
    publish()
  }
}

function run(queryClient: QueryClient) {
  client = queryClient
  clearTimeout(hideTimer)
  publish()
  for (; workers < PARALLEL_UPLOADS; workers += 1) void work().finally(() => (workers -= 1))
}

type NewItem = Pick<Item, 'file' | 'projectId' | 'about'>

function add(added: NewItem[], queryClient: QueryClient) {
  if (!added.length) return
  round += 1
  // What is finished is not counted again.
  const open = state?.running ? items : items.filter(({ state: at }) => at === 'failed')
  items = [...open, ...added.map((item): Item => ({ ...item, state: 'waiting', sent: 0 }))]
  run(queryClient)
}

/** Imports photos in the background, after those that are already waiting. */
export const startImport = (files: File[], queryClient: QueryClient, projectId?: string) =>
  add(
    files.map((file) => ({ file, projectId })),
    queryClient
  )

export type MovedPhoto = { file: File; about: () => Promise<AboutPhoto> }

/** The same for photos of another app, with what it knows about them. */
export const startMove = (photos: MovedPhoto[], queryClient: QueryClient) =>
  add(photos, queryClient)

export function retryImport(queryClient: QueryClient) {
  items = items
    .filter(({ state: at }) => state?.running || at === 'failed')
    .map((item) => (item.state === 'failed' ? Object.assign(item, { state: 'waiting' }) : item))
  run(queryClient)
}

/** Stops the import, for example because the account is left. */
export function forgetImport() {
  clearTimeout(hideTimer)
  items = []
  publish()
}

export const useImport = () => useSyncExternalStore(subscribe, () => state)
