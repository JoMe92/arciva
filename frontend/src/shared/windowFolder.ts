import {
  checksumInFolder,
  chooseFolderInWindow,
  readInFolder,
  urlInFolder,
  type WindowFolder,
} from './api/windowFolders'
import { extensionOf } from './photoFiles'

// In the desktop application, the server is on the same computer. It opens the dialog of
// the system and reads the folder, because the browser in the window would first ask
// whether an address that nobody knows may see the files.

const KEY = 'arciva:window'
const HASH = '#window='

/** The window hands over its key in the address, from where it goes before anyone copies it. */
export function takeWindowKey() {
  if (!window.location.hash.startsWith(HASH)) return
  sessionStorage.setItem(KEY, window.location.hash.slice(HASH.length))
  history.replaceState(history.state, '', window.location.pathname + window.location.search)
}

/** Whether this page is in the window of the desktop application, which has a dialog. */
export const isInWindow = () => Boolean(sessionStorage.getItem(KEY))

/** Null if it was closed without a folder. */
export const chooseWindowFolder = () => chooseFolderInWindow(sessionStorage.getItem(KEY) ?? '')

type Place = { folder: string; path: string }

const places = new WeakMap<File, Place>()

/** Browsers know the type of a chosen file. */
const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  jfif: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  bmp: 'image/bmp',
  webp: 'image/webp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  jxl: 'image/jxl',
  jp2: 'image/jp2',
  psd: 'image/vnd.adobe.photoshop',
}

/**
 * Stands for a file that the server reads. It knows everything but its content: code that
 * wants to read it fails at once, instead of importing something empty.
 */
export function fileInFolder(
  folder: WindowFolder,
  path: string,
  { name, size, modified }: { name: string; size: number; modified: number }
): File {
  // Thousands of real ones take the browser seconds.
  const file = Object.create(File.prototype, {
    name: { value: name },
    size: { value: size },
    lastModified: { value: modified },
    type: { value: TYPES[extensionOf(name)] ?? '' },
    webkitRelativePath: { value: '' },
  }) as File
  places.set(file, { folder: folder.id, path })
  return file
}

/** Where the server finds the file. Undefined for files that the browser has. */
export const placeOf = (file: Blob) => places.get(file as File)

/** An address for the file, if the server has it. */
export function urlOf(file: File): string | undefined {
  const place = placeOf(file)
  return place && urlInFolder(place.folder, place.path)
}

/** The content of a file, wherever it is. */
export async function contentOf(file: File): Promise<Blob> {
  const place = placeOf(file)
  return place ? readInFolder(place.folder, place.path) : file
}

export const checksumAt = ({ folder, path }: Place) => checksumInFolder(folder, path)
