import { forgetEarlyAnswers } from '../api/early'
import { askServer, type Answer } from '../api/send'
import { answerOf } from './answer'
import { bringHere as readFromServer } from './bringHere'
import { beforeLogout, openSteps, removeSteps } from './leave'
import { dropChanges, lookAtGallery, noteOutside, photosInState } from './gallery'
import { Library } from './library'
import { keepOutboxHere, keptChanges, waitingEntries } from './outboxRows'
import { isOnServer } from './projects'
import { status } from './rows'
import { onSync, stopSync, sync, syncSoon, waitingChanges } from './sync'
import { bringRules, noteLogin, otherLibraries, takeBack, takeOver } from './takeOver'

/** The library that is open now, one at a time. Loaded only in an app that has the plugin. */

export {
  beforeLogout,
  bringRules,
  dropChanges,
  isOnServer,
  keptChanges,
  noteLogin,
  onSync,
  otherLibraries,
  photosInState,
  sync,
  takeBack,
  takeOver,
  waitingChanges,
}

let current: Library | null = null
let answerNow: Answer | null = null

export const currentLibrary = () => current

export const answer: Answer = (url, init) => (answerNow ?? askServer)(url, init)

function use(lib: Library | null) {
  if (current) {
    current.closed = true
    stopSync()
  }
  current = lib
  answerNow = lib && answerOf(lib)
}

/**
 * Opens the library that the app names. With `account`, only if it belongs to it: nobody sees
 * the photos and changes of another account.
 */
export async function open(account?: string): Promise<boolean> {
  const { scope } = await status()
  const lib = scope === null ? null : new Library(scope)
  if (!lib || (account !== undefined && !lib.alone && lib.account !== account)) {
    if (current) forgetEarlyAnswers()
    use(null)
    return false
  }
  if (current?.scope !== scope) {
    if (current) forgetEarlyAnswers()
    use(lib)
  }
  return true
}

export const close = () => use(null)

/** What waited in the outbox when the server was asked. It can arrive while the answers come. */
const waited = new WeakMap<Library, Awaited<ReturnType<typeof waitingEntries>>>()

/** Before the end of the session, for a library that stays open on the phone. */
export async function bringHere(lib: Library): Promise<void> {
  waited.set(lib, await waitingEntries(lib))
  await readFromServer(lib)
}

/** After the end of the session. Nothing of this account writes any more. */
export async function part(goodbye: 'phone' | 'remove'): Promise<void> {
  const lib = current
  close()
  if (!lib || lib.alone) return
  if (goodbye === 'phone') await keepOutboxHere(lib, waited.get(lib))
  await lib.write(goodbye === 'phone' ? openSteps(lib.scope, Date.now()) : removeSteps(lib.scope))
}

let looking: Promise<void> | null = null
let lookAgain = false

/** Compares the library with the gallery and with the rules of the backup, and sends what waits. */
export function look(): Promise<void> {
  if (looking) {
    lookAgain = true
    return looking
  }
  looking = (async () => {
    do {
      lookAgain = false
      const lib = current
      if (!lib) return
      await lookAtGallery(lib, () => current === lib)
      if (current === lib) await sync(lib)
    } while (lookAgain)
  })()
    .catch((error) => console.error('The gallery could not be compared with the library', error))
    .finally(() => (looking = null))
  return looking
}

/** Until the look that runs now has an end. Begins none. */
export const untilLooked = async () => void (await looking)

const NOTE_MS = 1_000
let noting: ReturnType<typeof setTimeout> | undefined

/**
 * A backup says with each photo that something is different. Changes that could not be sent are
 * not tried again each time, as they cost requests, but once more later.
 */
const RELEASE_MS = 60_000
const released = new WeakMap<Library, { at: number; next?: ReturnType<typeof setTimeout> }>()

function releaseHeld(lib: Library) {
  if (!lib.held.size) return
  const last = released.get(lib)
  const wait = last ? last.at + RELEASE_MS - Date.now() : 0
  if (wait <= 0) {
    clearTimeout(last?.next)
    released.set(lib, { at: Date.now() })
    lib.held.clear()
  } else if (!last!.next)
    last!.next = setTimeout(() => {
      last!.next = undefined
      releaseHeld(lib)
      syncSoon(lib)
    }, wait)
}

/** The app has changed rows, for example after an upload. There can be many in a row. */
export function outsideChange() {
  noting ??= setTimeout(() => {
    noting = undefined
    const lib = current
    if (!lib) return
    releaseHeld(lib)
    noteOutside(lib).catch((error) => console.error('Changed photos are not known', error))
    syncSoon(lib)
  }, NOTE_MS)
}

export const renamed = (from: string, to: string) => current?.rename(from, to)
