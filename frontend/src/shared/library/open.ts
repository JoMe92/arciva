import { forgetEarlyAnswers } from '../api/early'
import { askServer, type Answer } from '../api/send'
import { answerOf } from './answer'
import { dropChanges, lookAtGallery, noteOutside, photosInState } from './gallery'
import { Library } from './library'
import { keptChanges } from './outboxRows'
import { status } from './rows'
import { onSync, stopSync, sync, syncSoon, waitingChanges } from './sync'
import { otherLibraries, takeOver } from './takeOver'

/** The library that is open now, one at a time. Loaded only in an app that has the plugin. */

export {
  dropChanges,
  keptChanges,
  onSync,
  otherLibraries,
  photosInState,
  sync,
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

const accountOf = (scope: string) => scope.slice(scope.lastIndexOf(' ') + 1)

/**
 * Opens the library that the app names. With `account`, only if it belongs to it: nobody sees
 * the photos and changes of another account.
 */
export async function open(account?: string): Promise<boolean> {
  const { scope } = await status()
  if (scope === null || (account !== undefined && scope !== '' && accountOf(scope) !== account)) {
    if (current) forgetEarlyAnswers()
    use(null)
    return false
  }
  if (current?.scope !== scope) {
    if (current) forgetEarlyAnswers()
    use(new Library(scope))
  }
  return true
}

export const close = () => use(null)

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

const NOTE_MS = 1_000
let noting: ReturnType<typeof setTimeout> | undefined

/** The app has changed rows, for example after an upload. There can be many in a row. */
export function outsideChange() {
  noting ??= setTimeout(() => {
    noting = undefined
    const lib = current
    if (!lib) return
    lib.held.clear()
    noteOutside(lib).catch((error) => console.error('Changed photos are not known', error))
    syncSoon(lib)
  }, NOTE_MS)
}

export const renamed = (from: string, to: string) => current?.rename(from, to)
