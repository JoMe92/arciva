import { t } from './i18n'
import { loadFile } from './api/files'
import { settingsToMove } from './movedSettings'
/** What the app for phones adds to the interface. In a browser, none of this is there. */

type Bridge = {
  isNativePlatform?: () => boolean
  /** Only on an iPhone, where the interface has an address of its own. */
  server?: string | null
  plugins?: string[]
  nativePromise: <T>(plugin: string, method: string, options?: object) => Promise<T>
  addListener?: (plugin: string, event: string, listener: (data: never) => void) => unknown
}

const bridge = (): Bridge | null => {
  const found = (window as Window & { Capacitor?: Bridge }).Capacitor
  return found?.isNativePlatform?.() ? found : null
}

export const isNative = () => bridge() !== null

/** Whether the app has this part. The one for Android has all of them. */
export const hasPlugin = (name: string) => {
  const app = bridge()
  return app !== null && (app.plugins?.includes(name) ?? true)
}

/** The address of the server, as others have to type it. */
export const serverOrigin = () => bridge()?.server ?? window.location.origin

/** The app for iPhone and iPad, whose interface has an address of its own. */
export const isApple = () => window.location.protocol === 'arciva:'

/** WebKit gives an app the content of a request only as a whole, so large files go in parts. */
export const sendsInParts = isApple

/** Calls the app. Only for what is shown nowhere else. */
export const callNative = <T>(plugin: string, method: string, options: object = {}) => {
  const app = bridge()
  return app
    ? app.nativePromise<T>(plugin, method, options)
    : Promise.reject<T>(new Error(t('This works only in the app for phones.')))
}

/** Hears an event of a part of the app, for as long as the page is open. */
export const listenNative = <T>(plugin: string, event: string, listener: (data: T) => void) =>
  void bridge()?.addListener?.(plugin, event, listener as (data: never) => void)

/** The address of the interface until a server is chosen, see `Server.kt` and `PageRequest.swift`. */
const NO_SERVER = 'arciva.invalid'

export const needsServer = (hostname = window.location.hostname) => hostname === NO_SERVER

let canConnect = true
let parked = false
export const isCloudPaused = () => parked
export const allowsServer = () => canConnect

type ServerState = {
  alone?: boolean
  canConnect?: boolean
  parked?: boolean
  canSwitch?: boolean
}

const serverState = () => callNative<ServerState>('ArcivaServer', 'state')

/** Older builds cannot open a library without a server. */
export const phoneLibraryState = () =>
  serverState().then(
    (state) => {
      parked = state?.parked === true
      canConnect = state?.canConnect !== false && !parked
      return state?.alone
    },
    () => undefined
  )

/** Only a configured Android installation can reopen the other library. */
export async function canSwitchLibrary() {
  if (!canBeAlone() || !hasPlugin('ArcivaServer')) return false
  const state = await serverState().catch(() => null)
  return state?.canSwitch === true && state.parked === needsServer()
}

/** Reopening at the other origin keeps cookies and pending edits in their own library. */
export function switchLibrary(phone: boolean) {
  const settings = settingsToMove()
  // A filter such as "Without phone photos" would hide the entire gallery.
  delete settings['arciva:photo-source']
  return callNative<void>('ArcivaServer', 'switchLibrary', { phone, settings })
}

export const startAlone = () => callNative<void>('ArcivaServer', 'startAlone')

/** Whether the app was used without a server before this one, and will be again after it. */
export const wasAlone = () =>
  callNative<{ before?: boolean }>('ArcivaServer', 'state').then(
    ({ before }) => before === true,
    () => false
  )

/** With `alone`, the library of this phone is what comes next, and not the form for an address. */
export const disconnectServer = (alone = false) =>
  bridge()!.nativePromise<void>('ArcivaServer', 'disconnect', {
    settings: settingsToMove(),
    ...(alone ? { alone } : {}),
  })

export const canBeAlone = () => !isApple() && hasPlugin('ArcivaLibrary')

/** Icons of the system that can be seen on the page. The app only knows the mode of the phone. */
export function styleSystemBars(mode: 'light' | 'dark') {
  bridge()
    ?.nativePromise('SystemBars', 'setStyle', { style: mode.toUpperCase() })
    .catch(() => undefined)
}

/** A multiple of 3, so that the parts are complete in Base64. */
const PART_BYTES = 3 * 256 * 1024

async function toBase64(part: Blob): Promise<string> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(part)
  })
  return url.slice(url.indexOf(',') + 1)
}

/** Android keeps the finished JPEG until the share sheet has read it. */
export type DeviceImage = File | { nativeId: string; name: string }

export async function renderJpeg(
  photo: string,
  name: string,
  edits: object,
  edge: number,
  quality: number
): Promise<DeviceImage | null> {
  if (!isNative() || isApple()) return null
  const result = await callNative<{ id?: string }>('ArcivaFiles', 'render', {
    photo,
    name,
    edits: JSON.stringify(edits),
    edge,
    quality,
  }).catch(() => null)
  return result?.id ? { nativeId: result.id, name } : null
}

// A mixed batch still copies some files asynchronously. Closing the dialog must let
// that finish before discarding the other files.
const deliveries = new WeakMap<DeviceImage[], Set<Promise<void>>>()

export async function releaseImages(images: DeviceImage[]) {
  const ids = images.flatMap((image) => ('nativeId' in image ? [image.nativeId] : []))
  if (!ids.length) return
  await Promise.allSettled(deliveries.get(images) ?? [])
  await callNative('ArcivaFiles', 'release', { ids }).catch(() => undefined)
}

/** A batch can include pictures made by both renderers, in the order of the selection. */
export async function deliverImages(images: DeviceImage[], action: 'save' | 'share') {
  const app = bridge()!
  const active = deliveries.get(images) ?? new Set<Promise<void>>()
  deliveries.set(images, active)
  const delivery = pass(app, images).then((ids) =>
    app.nativePromise<void>('ArcivaFiles', action, { ids })
  )
  active.add(delivery)
  try {
    await delivery
  } finally {
    active.delete(delivery)
  }
}

/** Passes files to the app, and returns their IDs there. */
async function pass(app: Bridge, files: DeviceImage[]): Promise<string[]> {
  const ids: string[] = []
  for (const file of files) {
    if ('nativeId' in file) {
      ids.push(file.nativeId)
      continue
    }
    const { name, type } = file
    const { id } = await app.nativePromise<{ id: string }>('ArcivaFiles', 'create', { name, type })
    for (let start = 0; start < file.size; start += PART_BYTES) {
      const data = await toBase64(file.slice(start, start + PART_BYTES))
      await app.nativePromise('ArcivaFiles', 'append', { id, data })
    }
    ids.push(id)
  }
  return ids
}

/** Saves an image or film in the gallery of the phone, other files in the downloads. */
export async function saveNatively(url: string, name: string): Promise<void> {
  const app = bridge()!
  const blob = await (await loadFile(url)).blob()
  const ids = await pass(app, [new File([blob], name, { type: blob.type })])
  await app.nativePromise('ArcivaFiles', 'save', { ids })
}

/** Saves a file where the user wants it. False if they went back without saving. */
export async function saveFileAs(file: File): Promise<boolean> {
  const app = bridge()!
  const ids = await pass(app, [file])
  return (await app.nativePromise<{ saved: boolean }>('ArcivaFiles', 'saveAs', { ids })).saved
}

/** A WebView has no share sheet of its own. With this, the pages share as in a browser. */
export function addSharing() {
  const app = bridge()
  if (!app) return
  const share = async ({ files = [], title, text, url }: ShareData = {}) => {
    const ids = await pass(app, files)
    const words = [text, url].filter(Boolean).join('\n') || undefined
    await app.nativePromise('ArcivaFiles', 'share', { ids, title, text: words })
  }
  Object.defineProperties(navigator, {
    share: { configurable: true, value: share },
    canShare: { configurable: true, value: () => true },
  })
}
