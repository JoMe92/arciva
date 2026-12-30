import { useSyncExternalStore } from 'react'
import { askLibraryFirst } from '../api/send'
import { callNative, hasPlugin, listenNative } from '../native'
import { leaveOutbox, openOutbox, renamePhoto } from '../saving/outbox'
import type { OddPhoto, OddState } from './gallery'
import type { EditsState, ReadEdits, ToSave } from './editsFile'
import { t } from '../i18n'
import type { BeforeLogout, Goodbye } from './leave'
import { forgetGaps } from '../serverGaps'
import type { Library } from './library'
import type { ReplacedPhoto } from './replaced'
import type { SyncEvent, WaitingChange } from './sync'
import type { OtherLibrary } from './takeOver'

/**
 * The local library of the app for phones, see ADR-0018. This file is all that the rest of the
 * interface needs of it. In a browser, and in an app without the plugin, nothing of it is loaded.
 */

export { canDo, needsServerError, needsServerFor, type ServerAbility } from './abilities'
export type {
  BeforeLogout,
  Goodbye,
  OddPhoto,
  OtherLibrary,
  ReplacedPhoto,
  SyncEvent,
  WaitingChange,
}
export type { WaitingFor } from './sync'

type Parts = typeof import('./open')

let parts: Promise<Parts | null> = Promise.resolve(null)
let started = false
let isOpen = false
const listeners = new Set<() => void>()

function setOpen(next: boolean) {
  if (next === isOpen) return
  isOpen = next
  listeners.forEach((listener) => listener())
}

/** Whether photos of this phone are in the lists of the library and of the projects. */
export const isLibraryOpen = () => isOpen
export const subscribeLibrary = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const useLibraryOpen = () => useSyncExternalStore(subscribeLibrary, isLibraryOpen)

type PhotoId = { from: string; to: string }
const followers = new Set<(change: PhotoId) => void>()

/**
 * A photo has another ID now. Open lists, the selection and the editor have to follow. Requests
 * with the old ID still arrive, and their answers name the new one.
 */
export const onPhotoId = (listener: (change: PhotoId) => void) => {
  followers.add(listener)
  return () => void followers.delete(listener)
}

/**
 * Before the first request of the page. All of them wait until the app has said whose library it
 * is, which takes a moment.
 */
export function startLibrary() {
  if (started || !hasPlugin('ArcivaLibrary')) return
  started = true
  parts = import('./open')
    .then(async (found) => {
      setOpen(await found.open())
      return found
    })
    .catch((error) => {
      // An app that is older than the interface.
      console.warn('There is no local library', error)
      return null
    })
  askLibraryFirst(parts.then((found) => found && found.answer))
  listenNative<PhotoId>('ArcivaLibrary', 'photoId', (change) => {
    void parts.then((found) => {
      found?.renamed(change.from, change.to)
      renamePhoto(change.from, change.to)
      followers.forEach((listener) => listener(change))
    })
  })
  listenNative('ArcivaLibrary', 'changed', () => void parts.then((found) => found?.outsideChange()))
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void lookAtGallery()
  })
  window.addEventListener('online', () => void sendLibrary())
}

/**
 * Before anything of this account is shown. Then its changes that wait are known, and none of
 * another account. The app has to know the account already, see `keepFor`. With the email, the
 * library is found again after a change of the server, see `takeOver.ts`.
 */
export async function openLibrary(account: string, email?: string): Promise<void> {
  const found = await parts
  if (!found) return
  forgetGaps()
  // What waits of another account must not go out with the login of this one.
  await leaveOutbox(account)
  try {
    setOpen(await found.open(account))
  } catch (error) {
    console.error('The local library could not be opened', error)
    found.close()
    setOpen(false)
  }
  const lib = found.currentLibrary()
  if (!lib) return
  if (email)
    await found
      .noteLogin(lib, email)
      .catch((error) => console.warn('Nobody knows whose library this is', error))
  try {
    await found.takeBack(lib)
  } catch (error) {
    // It stays complete where it is, for the next start. Until then, the account has no library here:
    // a look at the gallery would begin a second one.
    console.warn('The library waits on the phone', error)
    found.close()
    setOpen(false)
    await openOutbox(account)
    return
  }
  await openOutbox(account, found.keptChanges(lib))
  await followRules(found, lib)
  void found.look()
}

const followRules = (found: Parts, lib: Library) =>
  found
    .bringRules(lib)
    .catch((error) => console.warn('The rules of the phone wait for the next start', error))

/** After a logout, nothing of the account is shown. Its rows stay on the phone, and locked. */
export async function closeLibrary(): Promise<void> {
  const found = await parts
  found?.close()
  setOpen(false)
}

/** What the user has to know before a logout. Null if the phone has no library to decide about. */
export const beforeLogout = () =>
  withLibrary<BeforeLogout | null>(null, (found, lib) => found.beforeLogout(lib))

/**
 * Before the session ends, for a library that stays open on the phone. Fails if the server does not
 * say what the photos of the phone have by now.
 */
export const bringHere = () => withLibrary<void>(undefined, (found, lib) => found.bringHere(lib))

/** Instead of `closeLibrary`, if the user does not want the library to be locked. */
export async function partLibrary(goodbye: 'phone' | 'remove'): Promise<void> {
  const found = await parts
  // What the page still writes belongs to the account.
  await leaveOutbox('')
  setOpen(false)
  await found?.part(goodbye)
  const rules = callNative('ArcivaBackup', 'partRules', { remove: goodbye === 'remove' })
  // Without them, the phone begins with the album of the camera.
  await (goodbye === 'phone' ? rules.catch(console.warn) : rules)
}

const withLibrary = async <T>(
  otherwise: T,
  use: (found: Parts, lib: Library) => Promise<T>
): Promise<T> => {
  const found = await parts
  const lib = found?.currentLibrary()
  return found && lib ? use(found, lib) : otherwise
}

/** Sends what waits for photos that the server has by now. False if it could not be reached. */
export const sendLibrary = () => withLibrary(true, (found, lib) => found.sync(lib))

/** After a change of the rules, or for a list that should be up to date. */
export const lookAtGallery = () => withLibrary<void>(undefined, (found) => found.look())

/** Until the app has compared the library with the gallery, if it does so now. */
export const untilLooked = () => withLibrary<void>(undefined, (found) => found.untilLooked())

/** Without a server: photos that the user has brought in, without naming a project. */
export const putIntoPhoneProject = (ids: readonly string[]) =>
  withLibrary<void>(undefined, async (_, lib) =>
    (await import('./phoneProject')).putIntoPhoneProject(lib, ids)
  )

/** Whether the server has a project, as far as this phone knows. */
export const isProjectOnServer = (id: string) =>
  withLibrary(true, (found, lib) => found.isOnServer(lib, id))

/** Changes that wait, by photo and project, with the reason. Those of the outbox are not here. */
export const waitingChanges = () =>
  withLibrary<WaitingChange[]>([], (found, lib) => found.waitingChanges(lib))

/** Without a server: takes photos out of Arciva, or back in. The gallery stays as it is. */
export const setRemoved = (ids: readonly string[], removed: boolean) =>
  withLibrary<void>(undefined, async (_, lib) =>
    (await import('./gallery')).setRemoved(lib, ids, removed)
  )

/** Projects, stars and edits as the text of a file. Null if there are none. */
export const editsToSave = () =>
  withLibrary<ToSave | null>(null, async (_, lib) => (await import('./editsFile')).editsToSave(lib))

/** Brings the content of such a file into this library. Throws a message if it is none. */
export const readEditsFile = async (file: File): Promise<ReadEdits> => {
  const { MAX_BYTES, parseEdits, readEdits } = await import('./editsFile')
  if (file.size > MAX_BYTES) throw new Error(t('This file is too large. Nothing was changed.'))
  const content = parseEdits(await file.text())
  const done = await withLibrary<ReadEdits | null>(null, (found, lib) =>
    readEdits(lib, content, () => found.look())
  )
  if (!done) throw new Error(t('The library of this phone is not open. Nothing was changed.'))
  return done
}

/** When the last file was saved, and whether it is time for another one. */
export const editsState = () =>
  withLibrary<EditsState | null>(null, async (_, lib) =>
    (await import('./editsFile')).editsState(lib)
  )
export const noteEditsSaved = (at: number) =>
  withLibrary<void>(undefined, async (_, lib) => {
    await (await import('./editsFile')).noteSaved(lib, at)
  })
export const noteEditsAsked = () =>
  withLibrary<void>(undefined, async (_, lib) => {
    await (await import('./editsFile')).noteAsked(lib)
  })

/** Photos that are gone from the gallery, or in the trash of the server, or deleted there. */
export const photosInState = (state: OddState) =>
  withLibrary<OddPhoto[]>([], (found, lib) => found.photosInState(lib, state))

/**
 * Only after the user has said so: the changes of these photos are dropped, and rows of photos
 * that are gone. Gallery and server stay as they are.
 */
export const dropChanges = (ids: readonly string[]) =>
  withLibrary<void>(undefined, (found, lib) => found.dropChanges(lib, ids))

/** Photos whose file another app has changed, as long as their edits wait for an answer. */
export const replacedPhotos = () =>
  withLibrary<ReplacedPhoto[]>([], async (_, lib) =>
    (await import('./replaced')).replacedPhotos(lib)
  )

/** With `take`, their edits go to what the files are now. Otherwise they are dropped. */
export const settleReplaced = (ids: readonly string[], take: boolean) =>
  withLibrary<void>(undefined, async (found, lib) => {
    await (await import('./replaced')).settleReplaced(lib, ids, take)
    await found.sync(lib)
  })

/** The name of the photo in the gallery, for `openInGallery`. Null if it is not there. */
export const galleryIdOf = (id: string) =>
  withLibrary<string | null>(null, async (_, lib) => (await import('./place')).galleryIdOf(lib, id))

/**
 * Libraries of other servers on this phone. Those of other accounts of this one are not named, and
 * those that were taken over are not offered again. `apart` if the user has left it where it is.
 */
export const otherLibraries = () =>
  withLibrary<(OtherLibrary & { apart: boolean })[]>([], async (found, lib) => {
    const others = await found.otherLibraries(lib)
    if (!others.length) return []
    const decided = await (await import('./apart')).decisions(lib)
    // One that was taken over is only here again because it has something new.
    return others.map((other) => ({ ...other, apart: decided.get(other.scope) === 'apart' }))
  })

/** Libraries that this phone had with another login. Empty as well if there is none to take over. */
export const librariesOf = (email: string) =>
  withLibrary<OtherLibrary[]>([], (found, lib) => found.otherLibraries(lib, email))

/** The user begins with an empty library. The other one can still be taken over later. */
export const leaveLibrary = (scope: string) =>
  withLibrary<void>(undefined, async (_, lib) => {
    await (await import('./apart')).decide(lib, scope, 'apart')
  })

/**
 * Takes over one of `otherLibraries`, or with `email` one of `librariesOf`, with new IDs if needed.
 * The old one stays, and locked.
 */
export const takeOverLibrary = (scope: string, email?: string) =>
  withLibrary<void>(undefined, async (found, lib) => {
    await found.takeOver(lib, scope, email)
    await (await import('./apart')).decide(lib, scope, 'taken')
    await followRules(found, lib)
    await found.look()
  })

/** Changes of the phone have arrived at the server, or were merged with those of others. */
export function onSync(listener: (event: SyncEvent) => void): () => void {
  let stop = () => {}
  let stopped = false
  void parts.then((found) => {
    if (!stopped && found) stop = found.onSync(listener)
  })
  return () => {
    stopped = true
    stop()
  }
}
