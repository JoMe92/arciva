import { useCallback, useRef, useState, type RefObject } from 'react'
import { EditBatch, type EditSource } from '../edits/projectEdits'
import { countLabel } from '../../hub/utils'
import type { FilmAnalysis } from '../../../shared/api/assets'
import { hasStraightLines, isUncropped, straightAlready } from '../autoActions'
import {
  areQuickFixStatesEqual,
  createDefaultQuickFixState,
  type QuickFixState,
} from '../quickFixState'
import { startFilm } from './profiles'
import type { FilmKind } from './types'
import { t } from '../../../shared/i18n'

/** Few enough for a quick answer, so a whole roll shows progress. */
const BATCH = 12

type Step = { description: string; undo: () => void; redo: () => void }

/** What to take over from the analysis of a scan. */
export type FilmPart = 'all' | 'frame'

/**
 * The edits of a scan with what was found on it. A crop of the user stays, unless somebody asks
 * for the crop itself. `withSuggestion` treats other photos the same way.
 */
export function withAnalysis(
  own: QuickFixState,
  found: FilmAnalysis,
  part: FilmPart
): QuickFixState {
  const next = part === 'all' ? { ...own, film: startFilm(found, own.film) } : { ...own }
  if (found.crop && !hasStraightLines(own) && (part === 'frame' || isUncropped(own)))
    next.crop = { ...found.crop, aspectRatio: null }
  return next
}

/** Develops scans of film with values that suit each of them. */
export function useFilmDeveloper({
  analyze,
  statesRef,
  apply,
  inOrder,
  notify,
  pushStep,
}: {
  /** Leaves out photos that cannot be analysed. */
  analyze: (ids: string[], kind: FilmKind | null) => Promise<Record<string, FilmAnalysis>>
  /** The newest edits, which may change while the photos are analysed. */
  statesRef: RefObject<EditSource>
  apply: (states: EditBatch) => void
  /** Runs a change after the ones that were asked for before it. */
  inOrder: (task: () => void | Promise<void>) => void
  notify: (notice: { message: string; step?: Step }) => void
  pushStep: (step: Step) => void
}) {
  const busyRef = useRef(false)
  /** How many photos are done, while it works. */
  const [progress, setProgress] = useState<{ done: number; all: number } | null>(null)

  const run = useCallback(
    async (ids: string[], kind: FilmKind | null, part: FilmPart) => {
      const found: Record<string, FilmAnalysis> = {}
      let failed = false
      try {
        for (let start = 0; start < ids.length; start += BATCH) {
          setProgress({ done: start, all: ids.length })
          Object.assign(found, await analyze(ids.slice(start, start + BATCH), kind))
        }
      } catch (error) {
        console.error('Failed to analyse scans', error)
        failed = true
      }

      const before = new EditBatch()
      const after = new EditBatch()
      for (const [id, analysis] of Object.entries(found)) {
        const own = statesRef.current.get(id) ?? createDefaultQuickFixState()
        const next = withAnalysis(own, analysis, part)
        if (areQuickFixStatesEqual(own, next)) continue
        before.add(id, own)
        after.add(id, next)
      }
      const count = Object.keys(after.recipes).length
      const step = {
        description: part === 'all' ? t('Develop film') : t('Crop'),
        undo: () => inOrder(() => apply(before)),
        redo: () => inOrder(() => apply(after)),
      }
      if (count) {
        pushStep(step)
        apply(after)
      }

      const missed = ids.length - Object.keys(found).length
      const one = ids.length === 1
      if (missed) {
        const reason = failed
          ? ` ${t('Please check your connection and try again.')}`
          : ` ${t('The preview may not be ready yet.')}`
        notify({
          message: one
            ? t('The photo could not be analysed.{reason}', { reason })
            : t('{missed} could not be analysed.{reason}', { missed: countLabel(missed), reason }),
          step: count ? step : undefined,
        })
      } else if (part === 'frame' && !count) {
        const fits = Object.values(found).some(({ crop }) => crop)
        notify({
          message: fits
            ? one
              ? hasStraightLines(statesRef.current.get(ids[0]) ?? createDefaultQuickFixState())
                ? straightAlready()
                : t('The crop fits already.')
              : t('The crops fit already.')
            : one
              ? t('No edge was found around the picture.')
              : t('No edges were found.'),
        })
      } else if (part === 'frame' && one) {
        notify({
          message: isUncropped(before.first!.state)
            ? t('Cropped to the picture.')
            : t('Cropped to the picture, in place of your crop.'),
          step,
        })
      } else if (!one) {
        const value = countLabel(count)
        notify({
          message:
            part === 'all'
              ? t('{value} developed.', { value })
              : t('{value} cropped to the picture.', { value }),
          step,
        })
      }
    },
    [analyze, apply, inOrder, notify, pushStep, statesRef]
  )

  const develop = useCallback(
    (ids: string[], kind: FilmKind | null = null, part: FilmPart = 'all') => {
      if (!ids.length || busyRef.current) return
      busyRef.current = true
      setProgress({ done: 0, all: ids.length })
      inOrder(() =>
        run(ids, kind, part).finally(() => {
          busyRef.current = false
          setProgress(null)
        })
      )
    },
    [inOrder, run]
  )
  return { develop, progress }
}
