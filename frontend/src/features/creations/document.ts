import type {
  CreationDocument,
  CreationFilm,
  CreationItem,
  CreationPage,
  CreationPhoto,
  CreationPlace,
  CreationSize,
  CreationText,
} from '../../shared/api/creations'
import { collagePlaces } from '../workspace/socialCanvas'
import { t } from '../../shared/i18n'
import { formatDuration, formatSize } from '../../shared/format'

export type Format = CreationSize & {
  id: string
  label: string
  /** What the apps cover with their own buttons, as fractions of the height. */
  covered?: { top: number; bottom: number }
}

export const FORMAT_GROUPS: { label: string; formats: Format[] }[] = [
  {
    label: t('Social media'),
    formats: [
      { id: 'portrait', label: t('Portrait 4:5'), width: 2160, height: 2700, unit: 'px' },
      { id: 'tall', label: t('Portrait 3:4'), width: 2160, height: 2880, unit: 'px' },
      { id: 'square', label: t('Square 1:1'), width: 2160, height: 2160, unit: 'px' },
      { id: 'landscape', label: t('Landscape 1.91:1'), width: 2160, height: 1131, unit: 'px' },
      { id: 'wide', label: t('Television, YouTube 16:9'), width: 3840, height: 2160, unit: 'px' },
      {
        id: 'story',
        label: t('Story, Reel, TikTok 9:16'),
        width: 2160,
        height: 3840,
        unit: 'px',
        covered: { top: 0.14, bottom: 0.2 },
      },
    ],
  },
  {
    label: t('Print', undefined, 'printed on paper'),
    formats: [
      { id: '10x15', label: t('10 × 15 cm'), width: 100, height: 150, unit: 'mm' },
      { id: '13x18', label: t('13 × 18 cm'), width: 130, height: 180, unit: 'mm' },
      { id: '20x20', label: t('20 × 20 cm'), width: 200, height: 200, unit: 'mm' },
      { id: '30x30', label: t('30 × 30 cm'), width: 300, height: 300, unit: 'mm' },
      { id: 'a5', label: 'A5', width: 148, height: 210, unit: 'mm' },
      { id: 'a4', label: 'A4', width: 210, height: 297, unit: 'mm' },
      { id: 'a4-landscape', label: t('A4 landscape'), width: 297, height: 210, unit: 'mm' },
      { id: 'a3', label: 'A3', width: 297, height: 420, unit: 'mm' },
      { id: 'a3-landscape', label: t('A3 landscape'), width: 420, height: 297, unit: 'mm' },
    ],
  },
]
export const FORMATS = FORMAT_GROUPS.flatMap(({ formats }) => formats)

export const formatOf = ({ width, height, unit }: CreationSize) =>
  FORMATS.find(
    (format) => format.width === width && format.height === height && format.unit === unit
  )

/** The same limits as on the server. */
export const SIZE_LIMITS = { mm: [20, 1200], px: [100, 7100] } as const
export const MAX_ITEMS = 60
export const MAX_PAGES = 100
export const MAX_ZOOM = 8
/** Distance between lines of text, as a part of the size of the letters. */
export const LINE_HEIGHT = 1.25

/** Tenths of a millimetre, or whole pixels. */
export const roundTo = (value: number, unit: CreationSize['unit']) =>
  unit === 'mm' ? Math.round(value * 10) / 10 : Math.round(value)

const rounded = <T extends CreationPlace>(item: T, unit: CreationSize['unit']): T => ({
  ...item,
  x: roundTo(item.x, unit),
  y: roundTo(item.y, unit),
  width: Math.max(1, roundTo(item.width, unit)),
  height: Math.max(1, roundTo(item.height, unit)),
})

export type Spacing = {
  /** Around all photos, as a fraction of the short side of the page. */
  border: number
  /** Between the photos. */
  gap: number
}
export const NORMAL_SPACING: Spacing = { border: 0.05, gap: 0.025 }
/** Of music. Leaves room for the sound of the videos. */
export const USUAL_VOLUME = 0.8
const NO_SPACING: Spacing = { border: 0, gap: 0 }

export const NEW_FILM: CreationFilm = { seconds: 4, transition: 'fade', motion: true }
/** The same limits as on the server. */
export const FILM_SECONDS = [1, 60] as const
export const MAX_FILM_MINUTES = 15
/** How long a transition takes, and how much larger a page becomes, as on the server. */
export const FADE_SECONDS = 0.8
export const MOTION = 0.08
/** What is left of the music while a video can be heard, as on the server. */
export const BEHIND_A_VIDEO = 0.2

export const secondsOf = (page: CreationPage, film: CreationFilm) => page.seconds ?? film.seconds

export const filmLength = (pages: CreationPage[], film: CreationFilm) =>
  pages.reduce((sum, page) => sum + secondsOf(page, film), 0)

/** Like "1:05". Moved: `formatDuration` in `shared/format.ts`. */
export const timeLabel = formatDuration

/** The space that the photos of a page have, or the usual one if they lie freely. */
export function spacingOf({ items }: CreationPage, { width, height }: CreationSize): Spacing {
  const short = Math.min(width, height)
  const [first, second] = items.filter(({ type }) => type === 'photo')
  if (!first) return NORMAL_SPACING
  const border = first.x / short
  const beside = second && second.y === first.y
  const gap = second
    ? (beside ? second.x - first.x - first.width : second.y - first.y - first.height) / short
    : border / 2
  const regular = Math.abs(first.x - first.y) <= 1 && border >= 0 && border <= 0.3
  return regular && gap >= 0 && gap <= 0.1 ? { border, gap } : NORMAL_SPACING
}

/** Width / height of photos, as they are shown with their edits. */
export type Ratios = Record<string, number | undefined>
const DEFAULT_RATIO = 1.5

/** Puts the photos of a page in rows. Texts stay where they are. */
export function arrange(
  page: CreationPage,
  size: CreationSize,
  ratios: Ratios,
  { border, gap }: Spacing
): CreationPage {
  const photos = page.items.filter((item) => item.type === 'photo')
  if (!photos.length) return page
  const places = collagePlaces(
    photos.map(({ asset_id }) => ratios[asset_id] ?? DEFAULT_RATIO),
    size,
    border,
    gap
  )
  let next = 0
  return {
    ...page,
    items: page.items.map((item) =>
      item.type === 'photo' ? rounded({ ...item, ...places[next++] }, size.unit) : item
    ),
  }
}

export const newPhoto = (assetId: string, place: CreationPlace, fill = true): CreationPhoto => ({
  type: 'photo',
  asset_id: assetId,
  ...place,
  fill,
  focus_x: 0.5,
  focus_y: 0.5,
  zoom: 1,
  start: 0,
  volume: 1,
})

const EMPTY_PLACE = { x: 0, y: 0, width: 1, height: 1 }

/** The photos of each page. A video is alone on its page. */
export function groupsOf(
  ids: string[],
  perPage: number,
  videos: ReadonlySet<string> = new Set()
): string[][] {
  const groups: string[][] = []
  let open = false
  for (const id of ids) {
    const alone = videos.has(id)
    if (alone || !open || groups[groups.length - 1].length >= perPage) groups.push([id])
    else groups[groups.length - 1].push(id)
    open = !alone
  }
  return groups.length ? groups : [[]]
}

export function newDocument(
  photoIds: string[],
  { width, height, unit }: CreationSize,
  options: {
    perPage: number
    fill: boolean
    ratios: Ratios
    film?: boolean
    videos?: ReadonlySet<string>
    /** How long the pages of the videos are shown. */
    seconds?: Record<string, number>
  }
): CreationDocument {
  const size = { width, height, unit }
  const pages: CreationPage[] = []
  for (const ids of groupsOf(photoIds, options.perPage, options.videos)) {
    const items = ids.map((id) => newPhoto(id, EMPTY_PLACE, options.fill))
    const page: CreationPage = { background: options.film ? '#000000' : '#ffffff', items }
    const seconds = options.seconds?.[ids[0]]
    if (seconds) page.seconds = seconds
    pages.push(arrange(page, size, options.ratios, options.film ? NO_SPACING : NORMAL_SPACING))
  }
  return { version: 1, size, pages, ...(options.film ? { film: NEW_FILM } : {}) }
}

/** How many photos the pages of a book have, so that it does not look the same everywhere. */
const BOOK_PATTERN = [1, 2, 3, 1, 4, 2]

/** How many photos each page of a book gets. `perPage` 0 changes from page to page. */
export function bookPages(count: number, perPage = 0): number[] {
  const pages: number[] = []
  for (let left = count; left > 0;) {
    const next = Math.min(left, perPage || BOOK_PATTERN[pages.length % BOOK_PATTERN.length])
    pages.push(next)
    left -= next
  }
  return pages
}

/** A cover with the title, and pages with the photos in their order. */
export function newBook(
  photoIds: string[],
  { width, height, unit }: CreationSize,
  { perPage, ratios, title }: { perPage: number; ratios: Ratios; title: string }
): CreationDocument {
  const size = { width, height, unit }
  const short = Math.min(width, height)
  const letters = Math.max(1, roundTo(short * 0.07, unit))
  const background = '#ffffff'
  const text = rounded(
    {
      ...newText(size),
      text: title,
      size: letters,
      x: width * 0.05,
      y: height * 0.86,
      width: width * 0.9,
      height: letters * LINE_HEIGHT,
    },
    unit
  )
  const cover: CreationPage = {
    background,
    items: photoIds.length
      ? [
          rounded(
            newPhoto(photoIds[0], { x: 0, y: 0, width, height: roundTo(height * 0.82, unit) }),
            unit
          ),
          text,
        ]
      : [text],
  }
  let next = 0
  const pages = bookPages(photoIds.length, perPage).map((count): CreationPage => {
    const ids = photoIds.slice(next, next + count)
    next += count
    const [ratio = DEFAULT_RATIO] = ids.map((id) => ratios[id])
    const wide = width / height
    // A photo with about the shape of the page takes all of it.
    const whole = count === 1 && Math.max(ratio / wide, wide / ratio) < 1.45
    const items = ids.map((id) => newPhoto(id, EMPTY_PLACE, whole || count > 1))
    return arrange({ background, items }, size, ratios, whole ? NO_SPACING : NORMAL_SPACING)
  })
  return { version: 1, size, pages: [cover, ...pages] }
}

export const textHeight = ({ text, size }: Pick<CreationText, 'text' | 'size'>) =>
  text.split('\n').length * size * LINE_HEIGHT

/** Whether black letters can hardly be read on a color like "#1f1e1b". */
const isDark = (color: string) => {
  const [red, green, blue] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16))
  return 0.3 * red + 0.6 * green + 0.1 * blue < 110
}

export function newText(
  { width, height, unit }: CreationSize,
  background = '#ffffff'
): CreationText {
  const color = isDark(background) ? '#ffffff' : '#1f1e1b'
  const size = Math.max(1, roundTo(Math.min(width, height) * 0.06, unit))
  const text = t('Your text')
  const place = {
    x: width * 0.1,
    y: (height - size * LINE_HEIGHT) / 2,
    width: width * 0.8,
    height: size * LINE_HEIGHT,
  }
  return rounded({ type: 'text', text, size, color, align: 'center', ...place }, unit)
}

/** Another size of the page: everything stays together, in the middle. */
export function resizeDocument(
  document: CreationDocument,
  { width, height, unit }: CreationSize
): CreationDocument {
  const old = document.size
  const scale = Math.min(width / old.width, height / old.height)
  const left = (width - old.width * scale) / 2
  const top = (height - old.height * scale) / 2
  return {
    ...document,
    size: { width, height, unit },
    pages: document.pages.map((page) => ({
      ...page,
      items: page.items.map((item) => {
        const place = {
          x: left + item.x * scale,
          y: top + item.y * scale,
          width: item.width * scale,
          height: item.height * scale,
        }
        return item.type === 'text'
          ? rounded({ ...item, ...place, size: Math.max(1, item.size * scale) }, unit)
          : rounded({ ...item, ...place }, unit)
      }),
    })),
  }
}

/** Lines that a moved edge has met, in the unit of the page. */
export type Guides = { x?: number; y?: number }

/** The smallest step that brings one of the edges to a line, if one is near. */
function nearest(edges: number[], lines: number[], reach: number) {
  let best: { step: number; line: number } | null = null
  for (const edge of edges) {
    for (const line of lines) {
      const step = line - edge
      if (Math.abs(step) <= reach && (!best || Math.abs(step) < Math.abs(best.step)))
        best = { step, line }
    }
  }
  return best
}

const linesOf = (length: number, others: { from: number; length: number }[]) => [
  0,
  length / 2,
  length,
  ...others.flatMap((other) => [
    other.from,
    other.from + other.length / 2,
    other.from + other.length,
  ]),
]

const across = (items: CreationPlace[]) => items.map(({ x, width }) => ({ from: x, length: width }))
const down = (items: CreationPlace[]) => items.map(({ y, height }) => ({ from: y, length: height }))

/** Moves an item. Near an edge or a middle of the page or of `others`, it meets it. */
export function moveItem<T extends CreationItem>(
  item: T,
  by: { x: number; y: number },
  size: CreationSize,
  others: CreationPlace[] = [],
  reach = 0
): { item: T; guides: Guides } {
  let x = item.x + by.x
  let y = item.y + by.y
  const guides: Guides = {}
  if (reach > 0) {
    const { width, height } = item
    const toX = nearest([x, x + width / 2, x + width], linesOf(size.width, across(others)), reach)
    const toY = nearest([y, y + height / 2, y + height], linesOf(size.height, down(others)), reach)
    if (toX) {
      x += toX.step
      guides.x = toX.line
    }
    if (toY) {
      y += toY.step
      guides.y = toY.line
    }
  }
  return { item: rounded({ ...item, x, y }, size.unit), guides }
}

export type Corner = { right: boolean; bottom: boolean }

/**
 * Pulls a corner. The opposite one stays. Texts get larger letters, and photos that are
 * shown as a whole, or with `keep`, keep their proportions.
 */
export function resizeItem<T extends CreationItem>(
  item: T,
  corner: Corner,
  by: { x: number; y: number },
  size: CreationSize,
  others: CreationPlace[] = [],
  { reach = 0, keep = false } = {}
): { item: T; guides: Guides } {
  const least = Math.max(1, Math.min(size.width, size.height) / 50)
  const guides: Guides = {}
  let edgeX = (corner.right ? item.x + item.width : item.x) + by.x
  let edgeY = (corner.bottom ? item.y + item.height : item.y) + by.y
  const proportional = keep || item.type === 'text' || !item.fill
  if (reach > 0 && !proportional) {
    const toX = nearest([edgeX], linesOf(size.width, across(others)), reach)
    const toY = nearest([edgeY], linesOf(size.height, down(others)), reach)
    if (toX) edgeX = guides.x = toX.line
    if (toY) edgeY = guides.y = toY.line
  }
  let width = Math.max(least, corner.right ? edgeX - item.x : item.x + item.width - edgeX)
  let height = Math.max(least, corner.bottom ? edgeY - item.y : item.y + item.height - edgeY)
  let scale = 1
  if (proportional) {
    scale = Math.max(width / item.width, height / item.height)
    width = item.width * scale
    height = item.height * scale
  }
  const place = {
    x: corner.right ? item.x : item.x + item.width - width,
    y: corner.bottom ? item.y : item.y + item.height - height,
    width,
    height,
  }
  const next = { ...item, ...place }
  if (next.type === 'text') {
    next.size = Math.max(1, roundTo(next.size * scale, size.unit))
    next.height = textHeight(next)
  }
  return { item: rounded(next, size.unit), guides }
}

export function itemName(item: CreationItem, names: Record<string, string>) {
  return item.type === 'text'
    ? t('Text: {value}', { value: item.text.split('\n')[0] || t('empty') })
    : t('Photo: {value}', { value: names[item.asset_id] ?? t('missing') })
}

/** A free placement can leave too little of an item to select it reliably. */
export function needsItemPicker(items: CreationItem[], size: CreationSize, pageWidth: number) {
  const scale = pageWidth / size.width
  return items.some(({ x, y, width, height }, index) => {
    const left = Math.max(x, 0)
    const top = Math.max(y, 0)
    const right = Math.min(x + width, size.width)
    const bottom = Math.min(y + height, size.height)
    return (
      (scale > 0 && Math.min(right - left, bottom - top) * scale < 44) ||
      itemAt(items, (left + right) / 2, (top + bottom) / 2) !== index
    )
  })
}

/** The topmost item at a point, or -1. */
export function itemAt(items: CreationItem[], x: number, y: number): number {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]
    const inside = x >= item.x && x <= item.x + item.width
    if (inside && y >= item.y && y <= item.y + item.height) return index
  }
  return -1
}

export const moved = <T>(list: T[], from: number, to: number): T[] => {
  const next = list.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}

export const photoIdsOf = (pages: CreationPage[]) => [
  ...new Set(
    pages.flatMap(({ items }) =>
      items.flatMap((item) => (item.type === 'photo' ? item.asset_id : []))
    )
  ),
]

/** How a size is shown: paper in centimetres, screens in pixels. */
export const sizeLabel = ({ width, height, unit }: CreationSize) =>
  unit === 'mm' ? formatSize(width / 10, height / 10, 'cm') : formatSize(width, height, 'px')

/** Equal content, whatever order the fields have. The server writes null for what is not set. */
export const sameContent = (a: unknown, b: unknown): boolean => {
  if (a === b || (a == null && b == null)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>]
  const keys = new Set([...Object.keys(left), ...Object.keys(right)])
  return [...keys].every((key) => sameContent(left[key], right[key]))
}
