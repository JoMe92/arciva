import { useEffect, useSyncExternalStore } from 'react'
import { hasPlugin } from './native'
import { isConnected, keptOf, subscribeConnection } from './offline'

/** Without a connection: whether something opens from this phone, or only with the server. */
export type PhotoPlace = 'phone' | 'server'

/** What is shown when it is opened. Null if the phone never keeps it, undefined if unknown. */
type Shown = string | null | undefined

const PLUGIN = 'ArcivaOffline'
/** Tiles that appear together are asked for together. */
const COLLECT_MS = 30
const FILES_PER_QUESTION = 500

/** Whether the phone has kept these addresses. Only for as long as there is no connection. */
let known = new Map<string, boolean>()
let version = 0
const asked = new Set<string>()
const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | undefined

function changed() {
  version += 1
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

// With a connection, more photos come onto the phone.
subscribeConnection(() => {
  known = new Map()
  asked.clear()
  changed()
})

/** The app makes these from the photos of the phone. */
const isOwn = (url: string) => url.includes('/_phone/')

/** As the app keeps it, without the address of the server. */
const pathOf = (url: string) => url.slice(Math.max(0, url.indexOf('/v1/')))

async function askApp() {
  timer = undefined
  const answers = known
  const paths = [...asked].filter((path) => !answers.has(path))
  for (let start = 0; start < paths.length; start += FILES_PER_QUESTION) {
    const some = paths.slice(start, start + FILES_PER_QUESTION)
    const here = new Set(await keptOf(some))
    if (answers !== known) return
    some.forEach((path) => answers.set(path, here.has(path)))
    changed()
  }
}

function ask(files: readonly Shown[]) {
  const before = asked.size
  for (const file of files) if (file && !isOwn(file)) asked.add(pathOf(file))
  if (asked.size === before || timer !== undefined) return
  // Without an answer, for example of an older app, nothing is marked.
  timer = setTimeout(() => void askApp().catch(console.error), COLLECT_MS)
}

function placeOf(file: Shown): PhotoPlace | undefined {
  if (file === undefined || isConnected() || !hasPlugin(PLUGIN)) return undefined
  if (file && isOwn(file)) return 'phone'
  const here = file === null ? false : known.get(pathOf(file))
  return here === undefined ? undefined : here ? 'phone' : 'server'
}

/** Undefined with a connection, in a browser, and until the app has answered. */
export function usePhotoPlace(file: Shown): PhotoPlace | undefined {
  const connected = useSyncExternalStore(subscribeConnection, isConnected)
  useEffect(() => {
    if (!connected && hasPlugin(PLUGIN)) ask([file])
  }, [connected, file])
  return useSyncExternalStore(subscribe, () => placeOf(file))
}

/** The same for a whole list. `fileOf` is only called without a connection. */
export function usePhotoPlaces<T>(
  items: readonly T[],
  fileOf: (item: T) => Shown
): (item: T) => PhotoPlace | undefined {
  const marks = !useSyncExternalStore(subscribeConnection, isConnected) && hasPlugin(PLUGIN)
  useSyncExternalStore(subscribe, () => version)
  useEffect(() => {
    if (marks) ask(items.map(fileOf))
  }, [fileOf, items, marks])
  return (item) => (marks ? placeOf(fileOf(item)) : undefined)
}

const someNeedServer = () => [...known.values()].includes(false)

/** Whether a sign for the server can be on the page, which then needs a word. */
export const useSomeNeedServer = () => useSyncExternalStore(subscribe, someNeedServer)
