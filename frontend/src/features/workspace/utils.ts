export function cssVar(name: string, fallback: string) {
  if (typeof window === 'undefined') return fallback
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  return v || fallback
}

import { profilePreviewUrl } from '../../shared/api/profiles'
import { developmentOf, type QuickFixState } from './quickFixState'
import { ColorTag, type Photo } from './types'
import { formatDate, formatMonth } from '../../shared/format'

type Developed = Pick<Photo, 'type' | 'previewSrc' | 'onPhone' | 'reduced'>
/** What the small pictures of looks and tables need of a photo. */
export type PreviewPhoto = Developed & Pick<Photo, 'id' | 'thumbSrc'>

// The app has one picture of a RAW file, and no server that develops it.
const canDevelop = ({ type, onPhone, reduced }: Developed) => type === 'RAW' && !onPhone && !reduced

/** The preview of a photo as its RAW file is developed, before all other edits. */
export const developedPreview = (photo: Developed, state: QuickFixState | null | undefined) =>
  canDevelop(photo)
    ? profilePreviewUrl(photo.previewSrc, developmentOf(state))
    : (photo.previewSrc ?? null)

/** The same as a small picture. */
export function developedThumb(
  photo: Omit<PreviewPhoto, 'id'>,
  state: QuickFixState | null | undefined
): string | null {
  const development = canDevelop(photo) ? developmentOf(state) : null
  return development
    ? profilePreviewUrl(photo.previewSrc, development, 'thumb')
    : (photo.thumbSrc ?? null)
}

export const TOKENS = {
  clay500: cssVar('--clay-500', '#A56A4A'),
  sand50: cssVar('--sand-50', '#FBF7EF'),
  sand100: cssVar('--sand-100', '#F6EEDD'),
  sand300: cssVar('--sand-300', '#E3D4B1'),
  sand500: cssVar('--sand-500', '#CBB58F'),
  basalt700: cssVar('--basalt-700', '#332F2B'),
  charcoal800: cssVar('--charcoal-800', '#1F1E1B'),
  river500: cssVar('--river-500', '#6B7C7A'),
}

export function computeCols(containerWidth: number, size: number, gap: number): number {
  if (!Number.isFinite(containerWidth) || containerWidth <= 0) return 1
  if (!Number.isFinite(size) || size <= 0) return 1
  const divisor = size + gap
  if (divisor <= 0) return 1
  const possible = Math.floor((containerWidth + gap) / divisor)
  return Math.max(1, possible)
}

export const COLOR_MAP: Record<ColorTag, string> = {
  None: '#E5E7EB',
  Red: '#F87171',
  Green: '#34D399',
  Blue: '#60A5FA',
  Yellow: '#FBBF24',
  Purple: '#C084FC',
}

/** Moved: `formatDate` in `shared/format.ts`. Kept for the panel of a project. */
export const PROJECT_DATE_FORMAT: { format: (date: Date) => string } | null = {
  format: formatDate,
}

/** Moved: `formatMonth` in `shared/format.ts`. Kept for the tree of dates. */
export const localizedMonthLabel = (date: Date): string => formatMonth(date)

export function makeMonthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function makeDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
