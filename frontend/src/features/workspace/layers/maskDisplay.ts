import { useCallback, useState } from 'react'
import { t } from '../../../shared/i18n'

/** When the photo shows where the chosen layer applies. */
export type MaskView = 'always' | 'painting' | 'never'
export type MaskColor = 'red' | 'green' | 'blue' | 'yellow'
export type MaskDisplay = { view: MaskView; color: MaskColor }

export const MASK_VIEWS: { value: MaskView; label: string; notice: string }[] = [
  { value: 'always', label: t('Always'), notice: t('The mask is always shown.') },
  {
    value: 'painting',
    label: t('While painting'),
    notice: t('The mask is shown while you change it.'),
  },
  { value: 'never', label: t('Never'), notice: t('The mask is not shown.') },
]

/** Red is lost on skin and in a sunset, so there are others. */
export const MASK_COLORS: { value: MaskColor; label: string; rgb: [number, number, number] }[] = [
  { value: 'red', label: t('Red'), rgb: [230, 40, 30] },
  { value: 'green', label: t('Green'), rgb: [30, 200, 60] },
  { value: 'blue', label: t('Blue'), rgb: [40, 90, 255] },
  { value: 'yellow', label: t('Yellow'), rgb: [255, 215, 0] },
]

const KEY = 'workspace-mask-display'

function read(): MaskDisplay {
  const found: MaskDisplay = { view: 'painting', color: 'red' }
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    if (MASK_VIEWS.some(({ value }) => value === saved?.view)) found.view = saved.view
    if (MASK_COLORS.some(({ value }) => value === saved?.color)) found.color = saved.color
  } catch {
    // Then it is as on the first day.
  }
  return found
}

/** This device remembers how masks are shown. */
export function useMaskDisplay() {
  const [display, setDisplay] = useState(read)
  const change = useCallback(
    (part: Partial<MaskDisplay>) =>
      setDisplay((prev) => {
        const next = { ...prev, ...part }
        try {
          window.localStorage.setItem(KEY, JSON.stringify(next))
        } catch {
          // It counts until the page is closed.
        }
        return next
      }),
    []
  )
  return [display, change] as const
}
