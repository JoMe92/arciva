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

/**
 * Whether an older server would lose a part of what a request saves. What waits is asked this as
 * well before it is sent, so that both always agree. `base` is what the change is based on: it is
 * only compared, and such a server compares it without the parts that its own state does not have.
 */
export const losesEdits = (value: unknown): boolean => {
  if (Array.isArray(value)) return typeof value[0] === 'object' && value.some(losesEdits)
  if (!value || typeof value !== 'object') return false
  return (
    needsNewLooks(value) ||
    needsNewEdits(value) ||
    Object.entries(value).some(([name, inner]) => name !== 'base' && losesEdits(inner))
  )
}

/** Whether a request would save something that an older server loses. */
export function savesNewEdits(url: string, init?: RequestInit): boolean {
  if (typeof init?.body !== 'string' || !EDITS.test(url) || !SIGNS.test(init.body)) return false
  return losesEdits(JSON.parse(init.body))
}
