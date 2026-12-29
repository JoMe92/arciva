import { useMemo, useSyncExternalStore } from 'react'
import { t } from './i18n'
import { hasPlugin, needsServer } from './native'
import {
  endPermit,
  loadPictures,
  lookAtConnection,
  mayLoad,
  permitPaths,
  pathOf,
  keptOf,
  type MobileDataReason,
  type MobileDataStatus,
  type OfflineStatus,
} from './offline'

/**
 * Whether pictures may cross the network, and which of them are on this phone already. Only the
 * app for phones knows it. In a browser, and with an older app, everything may be loaded.
 */

let status: MobileDataStatus | null = null
const listeners = new Set<() => void>()
/** Only for the network and what is allowed, not for each picture. */
const changes = new Set<() => void>()
const tell = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const withoutCount = (data: MobileDataStatus) => JSON.stringify({ ...data, used: null })

/** After an answer of the app, which always has the whole state. */
export function noteMobileData(next: MobileDataStatus | undefined) {
  if (!next) return
  const isNews = !status || withoutCount(status) !== withoutCount(next)
  status = next
  tell()
  if (isNews) tellChange()
}
/** The network has changed, or the user has allowed something. */
export const tellChange = () => changes.forEach((listener) => listener())
export const mobileData = () => status

/** A temporary permission on mobile data is for the pictures the user asks for. */
export const mayLoadAhead = () =>
  !status || (status.state === 'full' && status.network === 'free' && !status.saver)

/** Null in a browser and with an older app. */
export const useMobileData = () => useSyncExternalStore(subscribe, mobileData)

const holdsBack = () => status !== null && status.state !== 'full'
/** Whether pictures that are not on this phone are missing at the moment. */
export const useHoldsBack = () => useSyncExternalStore(subscribe, holdsBack)

/** Changes a setting and shows what the app answers. */
export async function changeMobileData(change: Promise<OfflineStatus>) {
  noteMobileData((await change).data)
}

/** An entry without an answer covers both queued and running requests. */
const here = new Map<string, boolean | undefined>()
const wanted = new Set<string>()
const counters = new Set<(path: string, change: number) => void>()

function notePicture(path: string, present: boolean) {
  const before = here.get(path)
  // An arrival can overtake an older answer. The phone keeps pictures until restart.
  if (before === true || before === present) return
  here.set(path, present)
  if (!present || before === false) counters.forEach((adjust) => adjust(path, present ? -1 : 1))
}

let timer: ReturnType<typeof setTimeout> | undefined
/** A grid asks for many tiles at once. */
const WAIT_MS = 30
const AT_ONCE = 1_000

async function askForWanted() {
  timer = undefined
  const paths: string[] = []
  for (const path of wanted) {
    wanted.delete(path)
    if (here.get(path) === undefined) paths.push(path)
    if (paths.length === AT_ONCE) break
  }
  if (!paths.length) return
  if (wanted.size) timer = setTimeout(() => void askForWanted(), 0)
  try {
    const kept = new Set(await keptOf(paths))
    paths.forEach((path) => notePicture(path, kept.has(path)))
  } catch (error) {
    // The tile then tries to load the picture, and says itself if it is not there.
    console.error(error)
    paths.forEach((path) => notePicture(path, true))
  }
  tell()
}

/** Whether the picture is on this phone. Undefined until the app has said it. */
export function isHere(url: string): boolean | undefined {
  const path = pathOf(url)
  // The gallery of the phone itself.
  if (path.startsWith('/_phone/')) return true
  const known = here.get(path)
  if (known === undefined && !here.has(path)) {
    here.set(path, undefined)
    wanted.add(path)
    timer ??= setTimeout(() => void askForWanted(), WAIT_MS)
  }
  return known
}

/**
 * How a tile shows this picture: `load` it as usual, or as `missing`. Undefined for the moment
 * in which nobody knows it.
 */
export function usePicture(path: string | null | undefined): 'load' | 'missing' | undefined {
  return useSyncExternalStore(subscribe, () => {
    if (!path || !holdsBack()) return 'load'
    const known = isHere(path)
    return known === undefined ? undefined : known ? 'load' : 'missing'
  })
}

/** How often each picture has arrived on this phone. */
const arrivals = new Map<string, number>()
/**
 * Changes when a picture that could not be shown has a new chance: it has arrived, or the network
 * costs nothing any more.
 */
export const usePictureChance = (path: string | null | undefined) =>
  useSyncExternalStore(
    subscribe,
    () => `${holdsBack()} ${path ? (arrivals.get(pathOf(path)) ?? 0) : 0}`
  )

/** A project can have many thousands of thumbnails. Only count the changed paths
 * when another batch arrives, even if several tiles use the same picture. */
function missingPictures(paths: readonly string[]) {
  const copies = new Map<string, number>()
  let missing = 0
  for (const url of paths) {
    const path = pathOf(url)
    copies.set(path, (copies.get(path) ?? 0) + 1)
    if (isHere(path) === false) missing++
  }
  const adjust = (path: string, change: number) => {
    missing += (copies.get(path) ?? 0) * change
  }
  return {
    read: () => missing,
    listen(listener: () => void) {
      // Answers may have arrived between rendering and subscribing.
      missing = 0
      for (const [path, count] of copies) if (here.get(path) === false) missing += count
      counters.add(adjust)
      const stop = subscribe(listener)
      return () => {
        counters.delete(adjust)
        stop()
      }
    },
  }
}

/** How many of these pictures are not on this phone. Zero if they may be loaded anyway. */
export function useMissing(paths: readonly string[]) {
  const limited = useHoldsBack()
  const many = useMemo(
    () => (limited && paths.length > 1 ? missingPictures(paths) : null),
    [limited, paths]
  )
  return useSyncExternalStore(
    many?.listen ?? subscribe,
    many?.read ?? (() => (limited && paths.length && isHere(paths[0]) === false ? 1 : 0))
  )
}

/**
 * Loads what is missing of these: exactly those that `useMissing` counts. Ends when the amount of the
 * month is reached, which the app then says itself, or if the phone is `full`.
 */
export async function loadMissing(
  paths: readonly string[]
): Promise<{ failed: number; full: boolean }> {
  const missing = paths.map(pathOf).filter((path) => here.get(path) === false)
  let failed = 0
  let full = false
  for (let start = 0; start < missing.length; start += AT_ONCE) {
    const part = missing.slice(start, start + AT_ONCE)
    const answer = await loadPictures(part)
    failed += answer.failed
    full = answer.full ?? false
    // The next part would be a new wish for the app, and go on beyond the amount.
    if (answer.skipped) break
  }
  return { failed, full }
}

/** The usual sizes, measured in design.md. Single photos differ much, so they are only a guess. */
export const USUAL_BYTES = { 256: 11_000, 512: 36_000, 1024: 130_000, 2048: 460_000 } as const

/** Only an app that counts mobile data knows what the network is like. */
const isUnknown = () => status === null && !isOlderApp && hasPlugin('ArcivaOffline')
/** After the first answer of an app from before mobile data was counted. */
let isOlderApp = false

/** Whether a question is possible at all. Without mobile data, nobody has to wait for it. */
export const mayCost = () => status?.network === 'metered' || isUnknown()

/** Asks the app what the network is like, for a page that has not heard of a change yet. */
export async function lookAtNetwork() {
  const { data } = await lookAtConnection()
  if (data) noteMobileData(data)
  else isOlderApp = true
}

/**
 * Before something large, such as a film or an upload by hand: null if it may cross the network,
 * or the reason to ask the user. In doubt, there is one. A browser is never asked. Pass null if
 * nobody knows the size.
 */
export async function reasonToAsk(bytes: number | null): Promise<MobileDataReason | null> {
  if (!mayCost()) return null
  try {
    if (isUnknown()) await lookAtNetwork()
    if (!mayCost()) return null
    const { allowed, reason } = await mayLoad(bytes)
    return allowed ? null : (reason ?? 'metered')
  } catch (error) {
    console.error(error)
    return 'unknown'
  }
}

type Question = { bytes: number | null; reason: MobileDataReason }
let question: (Question & { answer: (yes: boolean) => void }) | null = null
export const useDataQuestion = () => useSyncExternalStore(subscribe, () => question)
export function answerQuestion(yes: boolean) {
  const asked = question
  question = null
  tell()
  asked?.answer(yes)
}

/** Several actions ask one after another. */
let lastAnswer: Promise<unknown> = Promise.resolve()

/**
 * Asks the user before something large, if it would cost mobile data. The answer counts once.
 * Null for a no. With a yes, `reason` is what the user has seen, or null if nobody was asked.
 * With the `signal`, the question goes away together with what needs it.
 */
export async function askBefore(
  bytes: number | null,
  signal?: AbortSignal
): Promise<{ reason: MobileDataReason | null } | null> {
  if (!mayCost()) return { reason: null }
  const before = lastAnswer
  const answer = before.then(async () => {
    const reason = await reasonToAsk(bytes)
    if (!reason) return { reason }
    if (signal?.aborted) return null
    const takeBack = () => answerQuestion(false)
    const yes = await new Promise<boolean>((answer) => {
      question = { bytes, reason, answer }
      signal?.addEventListener('abort', takeBack)
      tell()
    })
    signal?.removeEventListener('abort', takeBack)
    return yes ? { reason } : null
  })
  lastAnswer = answer
  return answer
}

/** What the user has said yes to. `end` it when the action is over. */
export type Permission = { reason: MobileDataReason | null; end: () => void }

/**
 * The same, and tells the app which addresses belong to it. The app refuses large files without
 * this, so that a part of the interface that forgets to ask costs nothing.
 */
export async function permission(
  bytes: number | null,
  urls: readonly string[],
  { once = false, signal }: { once?: boolean; signal?: AbortSignal } = {}
): Promise<Permission | null> {
  const answer = await askBefore(bytes, signal)
  if (!answer) return null
  if (!answer.reason) return { reason: null, end: () => {} }
  const { id } = await permitPaths(
    urls.map((url) => pathOf(url).split('?')[0]),
    once
  )
  return { reason: answer.reason, end: () => void endPermit(id).catch(console.error) }
}

/** Sends or loads something large, if it may cross the network. Otherwise it fails with a message. */
export async function withPermission<T>(
  bytes: number | null,
  url: string | readonly string[],
  action: () => Promise<T>,
  signal?: AbortSignal
): Promise<T> {
  if (!mayCost()) return action()
  const allowed = await permission(bytes, [url].flat(), { signal })
  signal?.throwIfAborted()
  if (!allowed) throw new Error(t('Nothing was sent or loaded, because it would use mobile data.'))
  try {
    return await action()
  } finally {
    allowed.end()
  }
}

/** Hears when the network or what is allowed may have changed. */
export function onMobileData(listener: () => void) {
  changes.add(listener)
  return () => void changes.delete(listener)
}

/** Listens to the app. Called once, before the first page. */
export function startMobileData() {
  // Without a server, nothing crosses the network, so nothing is held back either.
  if (!hasPlugin('ArcivaOffline') || needsServer()) return
  window.addEventListener('arciva:data', (event) =>
    noteMobileData((event as Event & { data?: MobileDataStatus }).data)
  )
  window.addEventListener('arciva:pictures', (event) => {
    const { paths = [] } = event as Event & { paths?: string[] }
    paths.forEach((path) => {
      notePicture(path, true)
      arrivals.set(path, (arrivals.get(path) ?? 0) + 1)
    })
    if (paths.length) tell()
  })
  void lookAtNetwork().catch(console.error)
}

/** For tests. */
export function resetMobileData() {
  status = null
  isOlderApp = false
  question = null
  lastAnswer = Promise.resolve()
  here.clear()
  arrivals.clear()
  wanted.clear()
  clearTimeout(timer)
  timer = undefined
}
