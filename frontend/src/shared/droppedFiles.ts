type Entry = FileSystemFileEntry & FileSystemDirectoryEntry

const paths = new WeakMap<File, string>()

/** The path of a chosen or dropped file, from the folder that was chosen or dropped. */
export const pathOf = (file: File) => paths.get(file) || file.webkitRelativePath || file.name

/** The folder of a file, with those around it. Empty for a file chosen on its own. */
export const folderOf = (file: File) => pathOf(file).split('/').slice(0, -1).join('/')

const fileOf = async (entry: Entry) => {
  const file = await new Promise<File>((resolve, reject) => entry.file(resolve, reject))
  // Dropped files do not know their folder themselves.
  paths.set(file, entry.fullPath.replace(/^\/+/, ''))
  return file
}

async function entriesOf(folder: Entry): Promise<Entry[]> {
  const reader = folder.createReader()
  const all: Entry[] = []
  // Browsers return the content of a folder in portions, the last one is empty.
  for (;;) {
    const portion = await new Promise<Entry[]>((resolve, reject) =>
      reader.readEntries((entries) => resolve(entries as Entry[]), reject)
    )
    if (!portion.length) return all
    all.push(...portion)
  }
}

async function filesIn(entry: Entry, onUnreadable: (path: string) => void): Promise<File[]> {
  try {
    if (entry.isFile) return [await fileOf(entry)]
    const files: File[] = []
    for (const child of await entriesOf(entry))
      for (const file of await filesIn(child, onUnreadable)) files.push(file)
    return files
  } catch {
    // One of them, for example without permission, must not stop a whole year.
    onUnreadable(entry.fullPath)
    return []
  }
}

/** All dropped files, including those in folders. Names what cannot be read. */
export async function droppedFiles(
  data: DataTransfer,
  onUnreadable: (path: string) => void = () => {}
): Promise<File[]> {
  // Both are gone after the event, so they are read before anything is awaited.
  const files = Array.from(data.files)
  const entries = Array.from(data.items ?? []).flatMap(
    (item) => (item.webkitGetAsEntry?.() as Entry | null) ?? []
  )
  if (!entries.some((entry) => entry.isDirectory)) return files
  return (await Promise.all(entries.map((entry) => filesIn(entry, onUnreadable)))).flat()
}
