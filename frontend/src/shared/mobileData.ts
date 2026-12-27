import { useSyncExternalStore } from 'react'
import { hasPlugin } from './native'
import {
  fetchOffline,
  loadPictures,
  mayLoad,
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
const tell = () => listeners.forEach((listener) => listener())
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** After an answer of the app, which always has the whole state. */
export function noteMobileData(next: MobileDataStatus | undefined) {
  if (!next) return
  status = next
  tell()
}
export const mobileData = () => status

/** Null in a browser and with an older app. */
export const useMobileData = () => useSyncExternalStore(subscribe, mobileData)

const holdsBack = () => status !== null && status.state !== 'full'
/** Whether pictures that are not on this phone are missing at the moment. */
export const useHoldsBack = () => useSyncExternalStore(subscribe, holdsBack)

/** Changes a setting and shows what the app answers. */
export async function changeMobileData(change: Promise<OfflineStatus>) {
  noteMobileData((await change).data)
}

/** Which pictures are here, as far as somebody has asked. */
const here = new Map<string, boolean>()
let wanted = new Set<string>()
let timer: ReturnType<typeof setTimeout> | undefined
/** A grid asks for many tiles at once. */
const WAIT_MS = 30
const AT_ONCE = 1_000

async function askForWanted() {
  timer = undefined
  const paths = [...wanted].slice(0, AT_ONCE)
  wanted = new Set([...wanted].slice(AT_ONCE))
  if (wanted.size) timer = setTimeout(() => void askForWanted(), 0)
  try {
    const kept = new Set(await keptOf(paths))
    paths.forEach((path) => here.set(path, kept.has(path)))
  } catch (error) {
    // The tile then tries to load the picture, and says itself if it is not there.
    console.error(error)
    paths.forEach((path) => here.set(path, true))
  }
  tell()
}

/** Whether the picture is on this phone. Undefined until the app has said it. */
export function isHere(url: string): boolean | undefined {
  const path = pathOf(url)
  // The gallery of the phone itself.
  if (path.startsWith('/_phone/')) return true
  const known = here.get(path)
  if (known === undefined && !wanted.has(path)) {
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

/** How many of these pictures are not on this phone. Zero if they may be loaded anyway. */
export const useMissing = (paths: readonly string[]) =>
  useSyncExternalStore(subscribe, () =>
    holdsBack() ? paths.reduce((sum, path) => sum + (isHere(path) === false ? 1 : 0), 0) : 0
  )

/**
 * Loads what is missing of these: exactly those that `useMissing` counts. Ends when the amount of the
 * month is reached, which the app then says itself. Returns how many failed.
 */
export async function loadMissing(paths: readonly string[]): Promise<number> {
  const missing = paths.map(pathOf).filter((path) => here.get(path) === false)
  let failed = 0
  for (let start = 0; start < missing.length; start += AT_ONCE) {
    const part = missing.slice(start, start + AT_ONCE)
    const answer = await loadPictures(part)
    failed += answer.failed
    // The next part would be a new wish for the app, and go on beyond the amount.
    if (answer.skipped) break
  }
  return failed
}

/** The usual sizes, measured in design.md. Single photos differ much, so they are only a guess. */
export const USUAL_BYTES = { 256: 11_000, 512: 36_000, 1024: 130_000, 2048: 460_000 } as const

/**
 * Before something large, such as a film or an upload by hand: null if it may cross the network,
 * or the reason to ask the user. A browser is never asked.
 */
export async function reasonToAsk(bytes: number): Promise<MobileDataReason | null> {
  if (!status || status.network !== 'metered') return null
  try {
    const { allowed, reason } = await mayLoad(bytes)
    return allowed ? null : (reason ?? 'metered')
  } catch (error) {
    console.error(error)
    return null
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

/** Whether a question is possible at all. Without mobile data, nobody has to wait for it. */
export const mayCost = () => status?.network === 'metered'

/**
 * Asks the user before something large, if it would cost mobile data. The answer counts once.
 * Pass null if nobody knows the size.
 */
export async function askBefore(bytes: number | null): Promise<boolean> {
  const reason = await reasonToAsk(bytes ?? 0)
  if (!reason) return true
  // Two questions at once would hide each other.
  answerQuestion(false)
  return new Promise((answer) => {
    question = { bytes, reason, answer }
    tell()
  })
}

/** Listens to the app. Called once, before the first page. */
export function startMobileData() {
  if (!hasPlugin('ArcivaOffline')) return
  window.addEventListener('arciva:data', (event) =>
    noteMobileData((event as Event & { data?: MobileDataStatus }).data)
  )
  window.addEventListener('arciva:pictures', (event) => {
    const { paths = [] } = event as Event & { paths?: string[] }
    paths.forEach((path) => here.set(path, true))
    if (paths.length) tell()
  })
  void fetchOffline().then(({ data }) => noteMobileData(data), console.error)
}

/** For tests. */
export function resetMobileData() {
  status = null
  question = null
  here.clear()
  wanted.clear()
  clearTimeout(timer)
  timer = undefined
}
