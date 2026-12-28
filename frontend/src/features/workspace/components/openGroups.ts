const KEY = 'workspace-edit-groups'
/** In each part of the panel, only the first tool is open. The rest would fill the screen. */
const CLOSED_AT_FIRST = [
  'Camera profile of a scan',
  'Calibration',
  'Levels',
  'Curves',
  'HSL',
  'Point Color',
  'Black & White',
  'Color Grading',
  'Split Toning',
  'Lookup Table',
  'Versions',
  'Grain',
  'Vignette',
  'Geometry',
]

function read(): Record<string, boolean> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {}
  }
}

export const isGroupOpen = (name: string, byDefault = !CLOSED_AT_FIRST.includes(name)) =>
  read()[name] ?? byDefault

const listeners = new Set<(name: string) => void>()

/** Opens a tool that is further down and brings it into sight. */
export function showGroup(name: string) {
  rememberGroup(name, true)
  listeners.forEach((listen) => listen(name))
}

/** For the tools, until they are gone. */
export function onShowGroup(listen: (name: string) => void) {
  listeners.add(listen)
  return () => void listeners.delete(listen)
}

/** This device remembers which tools the user works with. */
export function rememberGroup(name: string, open: boolean) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...read(), [name]: open }))
  } catch {
    // The group is as before the next time.
  }
}
