import { useCallback, useState } from 'react'
import type { BrushSettings } from './brush'
import { brushKey, firstBrushOf } from './templates'

const KEY = 'workspace-brushes'
/** Enough for the templates that somebody uses. The oldest one goes first. */
const MOST = 40
const FIRST: BrushSettings = { size: 0.55, softness: 0.5, opacity: 1 }

type KeptBrush = BrushSettings & {
  /** The strength for taking away. Whoever paints in weak strokes still wants to erase at once. */
  remove?: number
  /** What an own template was saved with. */
  first?: BrushSettings
}
type Brushes = Record<string, KeptBrush>

const isShare = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1
const isBrush = (brush: BrushSettings | undefined) =>
  isShare(brush?.size) && isShare(brush?.softness) && isShare(brush?.opacity)

function read(): Brushes {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    return Object.fromEntries(
      Object.entries((saved ?? {}) as Brushes).filter(
        ([, brush]) =>
          isBrush(brush) &&
          (brush.remove === undefined || isShare(brush.remove)) &&
          (brush.first === undefined || isBrush(brush.first))
      )
    )
  } catch {
    return {}
  }
}

/**
 * The brush of each template, which this device keeps, and one for everything else. What a
 * template begins with is no good for the next one: a soft one for light, a small one for eyes.
 */
export function useBrushes(preset: string | undefined, removing: boolean) {
  const [brushes, setBrushes] = useState(read)
  const key = brushKey(preset)
  const change = useCallback(
    (at: string, edit: (brush: KeptBrush | undefined) => KeptBrush) =>
      setBrushes((prev) => {
        const { [at]: old, ...others } = prev
        const next = Object.fromEntries([...Object.entries(others), [at, edit(old)]].slice(-MOST))
        try {
          window.localStorage.setItem(KEY, JSON.stringify(next))
        } catch {
          // It counts until the page is closed.
        }
        return next
      }),
    []
  )
  /** The one to paint with. */
  const brushOf = useCallback(
    (wanted: string | undefined): BrushSettings => {
      const kept = brushes[brushKey(wanted)] ?? firstBrushOf(wanted) ?? FIRST
      return { size: kept.size, softness: kept.softness, opacity: kept.opacity }
    },
    [brushes]
  )
  const setBrush = useCallback(
    ({ opacity, ...shape }: BrushSettings) =>
      change(key, (old) => ({
        ...(old ?? firstBrushOf(preset) ?? FIRST),
        ...shape,
        ...(removing ? { remove: opacity } : { opacity }),
      })),
    [change, key, preset, removing]
  )
  /** The brush that a template was saved with, unless the user has changed it since then. */
  const offerBrush = useCallback(
    (of: string, brush: BrushSettings) => {
      if (!brushes[of] && !firstBrushOf(of)) change(of, () => ({ ...brush, first: brush }))
    },
    [brushes, change]
  )
  const kept = brushes[key]
  const first = kept?.first ?? firstBrushOf(preset) ?? FIRST
  const painting = brushOf(preset)
  return {
    brush: removing ? { ...painting, opacity: kept?.remove ?? 1 } : painting,
    /** What a reset leads back to. */
    firstBrush: removing ? { ...first, opacity: 1 } : first,
    brushOf,
    setBrush,
    offerBrush,
  }
}
