const KEY = 'workspace-edit-groups'
/** Open are only the tools that most photos need. All of them fill seven screens. */
const CLOSED_AT_FIRST = [
  'Profile',
  'Levels',
  'Curves',
  'HSL',
  'Point Color',
  'Black & White',
  'Color Grading',
  'Split Toning',
  'Lookup Table',
  'Detail',
  'Detail & Denoise',
  'Layers',
  'Retouch',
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

export const isGroupOpen = (title: string, byDefault = !CLOSED_AT_FIRST.includes(title)) =>
  read()[title] ?? byDefault

/** This device remembers which tools the user works with. */
export function rememberGroup(title: string, open: boolean) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...read(), [title]: open }))
  } catch {
    // The group is as before the next time.
  }
}
