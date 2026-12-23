type Entry = FileSystemFileEntry & FileSystemDirectoryEntry

const paths = new WeakMap<File, string>()

/** The path of a chosen or dropped file, from the folder that was chosen or dropped. */
export const pathOf = (file: File) => paths.get(file) || file.webkitRelativePath || file.name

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

async function filesIn(entry: Entry): Promise<File[]> {
  if (entry.isFile) return [await fileOf(entry)]
  const files: File[] = []
  for (const child of await entriesOf(entry)) files.push(...(await filesIn(child)))
  return files
}

/** All dropped files, including those in folders. */
export async function droppedFiles(data: DataTransfer): Promise<File[]> {
  // Both are gone after the event, so they are read before anything is awaited.
  const files = Array.from(data.files)
  const entries = Array.from(data.items ?? []).flatMap(
    (item) => (item.webkitGetAsEntry?.() as Entry | null) ?? []
  )
  if (!entries.some((entry) => entry.isDirectory)) return files
  try {
    return (await Promise.all(entries.map(filesIn))).flat()
  } catch {
    return files
  }
}
