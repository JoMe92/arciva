// Node types are not part of the application.
declare const process: {
  getBuiltinModule: (name: string) => {
    readFileSync: (path: string, encoding: string) => string
  }
}

/** Keep Vite's list of source paths, without transforming every file into a module. */
export function sourceFiles(files: Record<string, unknown>): Record<string, string> {
  const { readFileSync } = process.getBuiltinModule('node:fs')
  // Vitest can start in a different folder with --root.
  const root = (import.meta as ImportMeta & { dirname: string }).dirname + '/../../..'
  return Object.fromEntries(
    Object.keys(files).map((path) => [path, readFileSync(root + path, 'utf8')])
  )
}
