import { useCallback, useState } from 'react'
import type { BrushSettings } from './brush'
import { brushKey, LAYER_TEMPLATES } from './templates'

const KEY = 'workspace-brushes'
/** Enough for the templates that somebody uses. The oldest one goes first. */
const MOST = 40
const FIRST: BrushSettings = { size: 0.55, softness: 0.5, opacity: 1 }

type Brushes = Record<string, BrushSettings>

const isShare = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1

function read(): Brushes {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}')
    return Object.fromEntries(
      Object.entries((saved ?? {}) as Brushes).filter(
        ([, brush]) => isShare(brush?.size) && isShare(brush.softness) && isShare(brush.opacity)
      )
    )
  } catch {
    return {}
  }
}

const builtIn = (preset: string | undefined) =>
  LAYER_TEMPLATES.flatMap(({ layers }) => layers).find((layer) => layer.preset === preset)?.brush

/**
 * The brush of each template, which this device keeps, and one for everything else. What a
 * template begins with is no good for the next one: a soft one for light, a small one for eyes.
 */
export function useBrushes(preset: string | undefined) {
  const [brushes, setBrushes] = useState(read)
  const key = brushKey(preset)
  const change = useCallback(
    (at: string, brush: BrushSettings) =>
      setBrushes((prev) => {
        const { [at]: old, ...others } = prev
        void old
        const next = Object.fromEntries([...Object.entries(others), [at, brush]].slice(-MOST))
        try {
          window.localStorage.setItem(KEY, JSON.stringify(next))
        } catch {
          // It counts until the page is closed.
        }
        return next
      }),
    []
  )
  const brushOf = useCallback(
    (wanted: string | undefined) => brushes[brushKey(wanted)] ?? builtIn(wanted) ?? FIRST,
    [brushes]
  )
  const setBrush = useCallback((brush: BrushSettings) => change(key, brush), [change, key])
  /** The brush that a template was saved with, unless the user has changed it since then. */
  const offerBrush = useCallback(
    (of: string, brush: BrushSettings) => {
      if (!brushes[brushKey(of)] && !builtIn(of)) change(brushKey(of), brush)
    },
    [brushes, change]
  )
  return { brush: brushOf(preset), brushOf, setBrush, offerBrush }
}
