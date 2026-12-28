import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useBack } from '../../../shared/back'
import { t } from '../../../shared/i18n'
import { quickFixStateToPayload, type QuickFixState } from '../quickFixState'
import { findGuides, type PhotoSource } from '../worker/client'
import { countingLines, tiltedByHand, withGuides } from './framing'
import {
  cornersOf,
  useGeometryReady,
  type GuideLine,
  type GuideMode,
  type Guides,
} from './geometry'

/** More of them say nothing new about a perspective. */
export const MAX_LINES = 4
const NEW_GUIDES: Guides = { mode: 'both', lines: [], strength: 1, aspect: 0 }

const PROBLEMS = {
  lineTooShort: t('One line is too short. Pull its ends further apart.'),
  linesTooClose: t('Two lines are too close to each other. Move them further apart.'),
  linesDisagree: t('These lines contradict each other. Move one of them, or remove it.'),
  tooStrong: t('This would distort the photo too much. Choose less strength, or move a line.'),
  tooSteep: t('These lines lean too much to become straight. Move one of them.'),
}

/** Why the photo does not follow. The last of them is known only here: no strength helps. */
function problemOf(guides: Guides, ratio: number) {
  const { problem } = cornersOf(guides, ratio)
  if (problem !== 'tooStrong') return problem
  return cornersOf({ ...guides, strength: 0 }, ratio).problem ? 'tooSteep' : problem
}

/** New lines stand beside each other, so that each can be reached. */
function newLine(lines: GuideLine[], direction: GuideLine['direction']): GuideLine {
  const place = [0.3, 0.7, 0.5, 0.15][
    lines.filter((line) => line.direction === direction).length % 4
  ]
  return direction === 'vertical'
    ? { from: [place, 0.25], to: [place, 0.75], direction }
    : { from: [0.25, place], to: [0.75, place], direction }
}

/** Lines on the open photo that become upright or level, for the panel and for the photo. */
export function useLineTool({
  source,
  state,
  ratio,
  possible,
  onChange,
  onOpen,
}: {
  source: PhotoSource | null
  state: QuickFixState | null
  /** Width / height of the whole photo. */
  ratio: number
  /** Not while something else is done on the photo. */
  possible: boolean
  onChange: (updater: (prev: QuickFixState) => QuickFixState, description?: string) => unknown
  /** Ends what else is done on the photo. */
  onOpen: () => void
}) {
  const ready = useGeometryReady()
  const assetId = source?.assetId ?? null
  const [session, setSession] = useState<{
    assetId: string | null
    mode: GuideMode
    open: boolean
    searching?: boolean
    nothing?: boolean
    /** The angle and the sliders went to 0, as the lines took effect. */
    replaced?: boolean
    /** Only the ends of this line can be dragged. */
    chosen?: number | null
  }>({ assetId: null, mode: 'both', open: false })
  const search = useRef<AbortController | null>(null)
  // The answer belongs to the photo that was open then.
  useEffect(() => () => search.current?.abort(), [assetId])

  const own = session.assetId === assetId ? session : null
  const saved = state?.geometry.guides ?? null
  const mode = saved?.mode ?? own?.mode ?? 'both'
  const active = Boolean(ready && assetId && possible && own?.open)
  // It does not come back by itself after something else was done on the photo.
  if (own?.open && !possible) setSession({ ...own, open: false })
  const latest = useRef({ onChange, onOpen, state })
  useLayoutEffect(() => {
    latest.current = { onChange, onOpen, state }
  })

  const problem = useMemo(
    () => (ready && saved ? problemOf(saved, ratio) : null),
    [ratio, ready, saved]
  )
  const lines = useMemo(() => countingLines({ mode, lines: saved?.lines ?? [] }), [mode, saved])
  const chosen = own?.chosen != null && own.chosen < lines.length ? own.chosen : null
  const tilted = Boolean(state && tiltedByHand(state))
  useBack(active, () => setSession((prev) => ({ ...prev, open: false })))

  // The same object as long as nothing changed, as the whole panel depends on it.
  return useMemo(() => {
    if (!ready || !assetId) return null

    const show = (change: Partial<typeof session>) =>
      setSession((prev) => ({
        ...(prev.assetId === assetId ? prev : { mode, open: false }),
        nothing: false,
        replaced: false,
        ...change,
        assetId,
      }))
    const save = (update: (guides: Guides) => Guides | null, anew?: boolean) => {
      const change = (prev: QuickFixState) =>
        withGuides(prev, update(prev.geometry.guides ?? { ...NEW_GUIDES, mode }), ratio, anew)
      const { state: before } = latest.current
      if (before && tiltedByHand(before) && !tiltedByHand(change(before))) show({ replaced: true })
      latest.current.onChange(change, t('Perspective'))
    }
    const setLines = (next: GuideLine[], nextMode = mode, choice: number | null = null) => {
      show({ mode: nextMode, chosen: choice })
      // Those that do not count now make room for new ones, the oldest first.
      const others = (saved?.lines ?? []).filter((line) => !lines.includes(line))
      const room = MAX_LINES - next.length
      save((guides) => ({
        ...guides,
        mode: nextMode,
        lines: [...(room > 0 ? others.slice(-room) : []), ...next],
      }))
    }
    const open = () => {
      latest.current.onOpen()
      show({ open: true, chosen: null })
    }
    const guide = () => {
      if (own?.searching) return t('Looking for lines…')
      if (own?.nothing) return t('No clear lines found. Draw them along edges yourself.')
      if (problem && problem !== 'tooFewLines') return PROBLEMS[problem]
      if (lines.length > 1 && own?.replaced && !tilted)
        return t(
          'The lines replace the angle of the crop and the sliders “By hand”: these are at 0 now. What you change from here comes on top.'
        )
      if (lines.length >= MAX_LINES && active)
        return t('The photo follows the four lines, more are not possible. Drag their ends.')
      if (active && chosen !== null)
        return t('Drag the ends of the chosen line, or draw another one.')
      if (lines.length > 1)
        return active
          ? t('The photo follows the lines. Tap a line to move its ends.')
          : t('This photo is straightened with lines.')
      if (lines.length === 1)
        return active
          ? t('One more line, and the photo becomes straight. Tap a line to move its ends.')
          : t('One more line, and the photo becomes straight.')
      if (!active) return t('Choose what should become straight, then draw lines on the photo.')
      if (mode === 'vertical') return t('Draw two lines along edges that should be upright.')
      if (mode === 'horizontal') return t('Draw two lines along edges that should be level.')
      return t('Draw two to four lines along edges that should be upright or level.')
    }

    return {
      active,
      ratio,
      mode,
      /** Those that count for the mode. */
      lines,
      full: lines.length >= MAX_LINES,
      searching: Boolean(own?.searching),
      message: guide(),
      failed: Boolean(own?.nothing || (problem && problem !== 'tooFewLines')),
      open,
      close: () => show({ open: false }),
      setLines,
      /** Null if none. A line that was just drawn is not chosen: the next may begin at its end. */
      chosen,
      choose: (index: number | null) => {
        if (index !== chosen) show({ chosen: index })
      },
      /** For those who cannot draw. */
      addLine: (direction: GuideLine['direction']) => {
        if (!active) open()
        // With only the other direction, the new line would not count.
        const other = direction === 'vertical' ? 'horizontal' : 'vertical'
        const all = mode === other ? (saved?.lines ?? []).slice(-MAX_LINES + 1) : lines
        // It stands anywhere, so its ends are what comes next.
        setLines([...all, newLine(all, direction)], mode === other ? 'both' : mode, all.length)
      },
      removeLine: (index: number) => setLines(lines.filter((_, other) => other !== index)),
      removeAll: () => {
        show({ mode })
        save(() => null)
      },
      chooseMode: (next: Exclude<GuideMode, 'auto'>) => {
        latest.current.onOpen()
        show({ open: true, mode: next })
        if (saved && saved.mode !== next) save((guides) => ({ ...guides, mode: next }))
      },
      auto: async () => {
        const { state: edits } = latest.current
        if (!source || own?.searching) return
        search.current?.abort()
        const controller = new AbortController()
        search.current = controller
        show({ searching: true })
        let found: Guides | null = null
        try {
          const payload = (edits && quickFixStateToPayload(edits)) ?? {}
          found = await findGuides(source, 'auto', payload, controller.signal)
        } catch (error) {
          if (!controller.signal.aborted) console.error('Looking for lines failed', error)
        }
        if (controller.signal.aborted)
          return setSession((prev) =>
            prev.assetId === assetId ? { ...prev, searching: false } : prev
          )
        show({ searching: false, nothing: !found })
        if (!found) return
        const { lines: edges } = found
        save((guides) => ({ ...guides, mode: 'auto', lines: edges }), true)
      },
    }
  }, [active, assetId, chosen, lines, mode, own, problem, ratio, ready, saved, source, tilted])
}

export type LineTool = NonNullable<ReturnType<typeof useLineTool>>
