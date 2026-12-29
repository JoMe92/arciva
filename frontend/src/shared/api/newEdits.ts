import type { ServerFeature } from './features'

/** The server keeps everything that is listed here. The name stands for all of it. */
export const NEW_EDITS: ServerFeature = 'look-steps'

/**
 * What Arciva 0.55 and earlier does not know in the edits of a photo, with entries of lists under
 * the name of their list. Such a server leaves it out without a word, and answers that the edits
 * are saved. `backend/tests/fixtures/edit_fields.json` has the same names, and a test there fails
 * if a field of the edits is new and not in it.
 */
export const NEW_FIELDS = [
  'look',
  'blackWhite.aside',
  'geometry.corners',
  'geometry.guides',
  'grain.profile',
  'grain.scale',
  'grain.roughness',
  'grain.format',
  'grain.color',
  'grain.shadows',
  'grain.midtones',
  'grain.highlights',
  'grain.seed',
  'layers.preset',
  'layers.adjustments.blackWhite.aside',
]
const PATHS = NEW_FIELDS.map((field) => field.split('.'))

function has(value: unknown, [name, ...rest]: string[]): boolean {
  if (Array.isArray(value)) return value.some((entry) => has(entry, [name, ...rest]))
  if (!value || typeof value !== 'object') return false
  const inner = (value as Record<string, unknown>)[name]
  return rest.length ? has(inner, rest) : inner != null
}

/** Whether an older server would lose a part of these edits. */
export const needsNewEdits = (adjustments: object | null | undefined): boolean =>
  PATHS.some((path) => has(adjustments, path))

/** The same for a look that is saved: it can have a group, and another look below it. */
export const needsNewLooks = (look: {
  adjustments?: object
  category?: string | null
  over?: object | null
}): boolean => Boolean(look.category || look.over) || needsNewEdits(look.adjustments)

const EDITS = /\/(quick-fix(:batch)?|device-changes|versions|looks)(\/[^/?]+)?(\?|$)/
/** Quick to look for, as a request can have the masks of many photos. */
const SIGNS = new RegExp(
  `"(${[...new Set(PATHS.map((path) => path.at(-1))), 'over', 'category'].join('|')})":`
)

const anywhere = (value: unknown): boolean => {
  if (Array.isArray(value)) return typeof value[0] === 'object' && value.some(anywhere)
  if (!value || typeof value !== 'object') return false
  return needsNewLooks(value) || needsNewEdits(value) || Object.values(value).some(anywhere)
}

/** Whether a request would save something that an older server loses. */
export function savesNewEdits(url: string, init?: RequestInit): boolean {
  if (typeof init?.body !== 'string' || !EDITS.test(url) || !SIGNS.test(init.body)) return false
  return anywhere(JSON.parse(init.body))
}
