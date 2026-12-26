import { folderContent, type WindowFolder } from './api/windowFolders'
import { fileInFolder } from './windowFolder'

type Entry = FileSystemFileEntry & FileSystemDirectoryEntry

const paths = new WeakMap<File, string>()

/** The path of a chosen or dropped file, from the folder that was chosen or dropped. */
export const pathOf = (file: File) => paths.get(file) || file.webkitRelativePath || file.name

/** The folder of a file, with those around it. Empty for a file chosen on its own. */
export const folderOf = (file: File) => pathOf(file).split('/').slice(0, -1).join('/')

export type ReadOptions = {
  /** Called again and again, with all files found so far and the folder that is read. */
  onProgress?: (found: number, folder: string) => void
  onUnreadable?: (path: string) => void
  /** Ends the reading with an AbortError. */
  signal?: AbortSignal
}

/** A file or folder, no matter how the browser hands it over. */
type Node = {
  path: string
  /** Only for files. */
  file?: () => Promise<File>
  /** Only for folders. */
  children?: () => Promise<Node[]>
}

/** The browser asks the system for each file. One after another takes minutes. */
const READ_AT_ONCE = 32

const byName = new Intl.Collator(undefined, { numeric: true })

async function readAll(roots: Node[], options: ReadOptions): Promise<File[]> {
  const { onProgress, onUnreadable, signal } = options
  const files: File[] = []

  const readFiles = async (nodes: Node[], folder: string) => {
    for (let start = 0; start < nodes.length; start += READ_AT_ONCE) {
      signal?.throwIfAborted()
      const read = await Promise.all(
        nodes.slice(start, start + READ_AT_ONCE).map(async ({ path, file }) => {
          try {
            const found = await file!()
            // Such files do not know their folder themselves.
            paths.set(found, path)
            return found
          } catch {
            // One of them, for example without permission, must not stop a whole year.
            onUnreadable?.(path)
            return null
          }
        })
      )
      for (const file of read) if (file) files.push(file)
      onProgress?.(files.length, folder)
    }
  }

  const readFolder = async ({ path, children }: Node): Promise<void> => {
    signal?.throwIfAborted()
    onProgress?.(files.length, path)
    let inside: Node[]
    try {
      inside = await children!()
    } catch {
      onUnreadable?.(path)
      return
    }
    inside.sort((a, b) => byName.compare(a.path, b.path))
    await readFiles(
      inside.filter(({ file }) => file),
      path
    )
    for (const child of inside) if (child.children) await readFolder(child)
  }

  await readFiles(
    roots.filter(({ file }) => file),
    ''
  )
  for (const root of roots) if (root.children) await readFolder(root)
  signal?.throwIfAborted()
  return files
}

function nodeOfEntry(entry: Entry): Node {
  const path = entry.fullPath.replace(/^\/+/, '')
  if (entry.isFile)
    return { path, file: () => new Promise((resolve, reject) => entry.file(resolve, reject)) }
  return {
    path,
    children: async () => {
      const reader = entry.createReader()
      const all: Node[] = []
      // Browsers return the content of a folder in portions, the last one is empty.
      for (;;) {
        const portion = await new Promise<Entry[]>((resolve, reject) =>
          reader.readEntries((entries) => resolve(entries as Entry[]), reject)
        )
        if (!portion.length) return all
        for (const child of portion) all.push(nodeOfEntry(child))
      }
    },
  }
}

export type Dropped = { files: File[]; entries: Entry[]; hasFolder: boolean }

/** What was dropped. It is gone after the event, so call this before anything is awaited. */
export function takeDropped(data: DataTransfer): Dropped {
  const files = Array.from(data.files)
  const entries = Array.from(data.items ?? []).flatMap(
    (item) => (item.webkitGetAsEntry?.() as Entry | null) ?? []
  )
  return { files, entries, hasFolder: entries.some((entry) => entry.isDirectory) }
}

/** All dropped files, including those in folders. */
export const readDropped = async (
  { files, entries, hasFolder }: Dropped,
  options: ReadOptions = {}
): Promise<File[]> => (hasFolder ? readAll(entries.map(nodeOfEntry), options) : files)

/** Both at once, for places that show no progress. Names what cannot be read. */
export const droppedFiles = (
  data: DataTransfer,
  onUnreadable?: (path: string) => void
): Promise<File[]> => readDropped(takeDropped(data), { onUnreadable })

/** Not in the types of TypeScript yet, as only some browsers have it. */
export type FolderHandle = {
  kind: 'directory'
  name: string
  values: () => AsyncIterable<FolderHandle | FileHandle>
}
type FileHandle = { kind: 'file'; name: string; getFile: () => Promise<File> }
type FolderPicker = (options: { id: string; mode: 'read' }) => Promise<FolderHandle>

const folderPicker = () =>
  (window as Window & { showDirectoryPicker?: FolderPicker }).showDirectoryPicker

/**
 * Whether the page can read a folder itself. Otherwise the browser reads it, says nothing
 * until it knows every file, and then asks whether to "upload" them. Needs HTTPS.
 */
export const canReadFolders = () => Boolean(window.isSecureContext && folderPicker())

/** Null if the user chose none. */
export async function pickFolder(): Promise<FolderHandle | null> {
  try {
    return await folderPicker()!.call(window, { id: 'arciva-import', mode: 'read' })
  } catch (error) {
    if ((error as Error).name === 'AbortError') return null
    throw error
  }
}

function nodeOfHandle(handle: FolderHandle | FileHandle, path: string): Node {
  if (handle.kind === 'file') return { path, file: () => handle.getFile() }
  return {
    path,
    children: async () => {
      const all: Node[] = []
      for await (const child of handle.values())
        all.push(nodeOfHandle(child, `${path}/${child.name}`))
      return all
    },
  }
}

function nodeInWindow(folder: WindowFolder, path: string, signal?: AbortSignal): Node {
  const within = (name: string) => (path ? `${path}/${name}` : name)
  return {
    path: path ? `${folder.name}/${path}` : folder.name,
    children: async () => {
      const { files, folders } = await folderContent(folder.id, path, signal)
      return [
        ...files.map((found) => ({
          path: `${folder.name}/${within(found.name)}`,
          file: async () => {
            const { name, size, modified } = found
            if (size === null) throw new Error(`Cannot read ${name}`)
            return fileInFolder(folder, within(name), { name, size, modified })
          },
        })),
        ...folders.map((name) => nodeInWindow(folder, within(name), signal)),
      ]
    },
  }
}

/** The same for a folder that was chosen in the window of the desktop application. */
export const readWindowFolder = (folder: WindowFolder, options: ReadOptions = {}) =>
  readAll([nodeInWindow(folder, '', options.signal)], options)

/** All files of a folder and of the folders in it. */
export const readFolder = (folder: FolderHandle, options: ReadOptions = {}) =>
  readAll([nodeOfHandle(folder, folder.name)], options)
