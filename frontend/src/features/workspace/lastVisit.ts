const KEY = 'workspace-last-visits'
/** Older projects open as a grid again. */
const KEPT = 50

export type Visit = { view: 'grid' | 'detail'; photoId: string | null }

function read(): [projectId: string, visit: Visit][] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch {
    return []
  }
}

/** Where the user was in a project the last time on this device. */
export const lastVisit = (projectId: string): Visit | undefined =>
  read().find(([id]) => id === projectId)?.[1]

export function rememberVisit(projectId: string, visit: Visit) {
  const others = read().filter(([id]) => id !== projectId)
  try {
    window.localStorage.setItem(KEY, JSON.stringify([[projectId, visit], ...others].slice(0, KEPT)))
  } catch {
    // The project opens at its start the next time.
  }
}

export function forgetVisits() {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // Nothing was stored either.
  }
}
