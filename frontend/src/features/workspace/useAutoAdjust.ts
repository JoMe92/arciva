import { useCallback, useRef, type RefObject } from 'react'
import { EditBatch, type EditSource } from './edits/projectEdits'
import { countLabel } from '../hub/utils'
import type { SuggestedAdjustments } from '../../shared/api/assets'
import { analyzePhotos, type EditNotice } from './analyzePhotos'
import {
  correctedParts,
  hasStraightLines,
  isUncropped,
  straightAlready,
  withSuggestion,
  type QuickFixAction,
} from './autoActions'
import { createDefaultQuickFixState } from './quickFixState'
import { t } from '../../shared/i18n'
import { formatNumber } from '../../shared/format'

/** Few enough for a quick answer, so a long selection shows progress. */
const BATCH = 24

const LINES_HINT = t('“Geometry” makes them upright with lines.')

type Step = { description: string; undo: () => void; redo: () => void }

/** Corrects photos with values that suit each of them. */
export function useAutoAdjust({
  suggest,
  statesRef,
  apply,
  save,
  inOrder,
  notify,
  pushStep,
}: {
  /** Leaves out photos that cannot be analysed. */
  suggest: (ids: string[]) => Promise<Record<string, SuggestedAdjustments>>
  /** The newest edits, which may change while the photos are analysed. */
  statesRef: RefObject<EditSource>
  apply: (states: EditBatch) => void
  /** Returns whether the edits of these photos have arrived on the server. */
  save: (ids: string[]) => Promise<boolean>
  /** Runs a change after the ones that were asked for before it. */
  inOrder: (task: () => void | Promise<void>) => void
  notify: (notice: EditNotice) => void
  pushStep: (step: Step) => void
}) {
  const busyRef = useRef(false)

  const run = useCallback(
    async (
      ids: string[],
      action: QuickFixAction,
      quiet: boolean,
      retry: (ids: string[]) => void
    ) => {
      const { found, failure } = await analyzePhotos(ids, {
        batchSize: BATCH,
        request: suggest,
        retry,
        progress: (start) => {
          if (ids.length > BATCH) {
            notify({
              message: t('Correcting photos: {start} of {length}…', {
                start: formatNumber(start),
                length: formatNumber(ids.length),
              }),
            })
          }
        },
      })

      const before = new EditBatch()
      const after = new EditBatch()
      let parts: string[] = []
      for (const [id, suggestion] of Object.entries(found)) {
        const own = statesRef.current.get(id) ?? createDefaultQuickFixState()
        const next = withSuggestion(own, suggestion, action)
        const changed = correctedParts(own, next)
        if (!changed.length) continue
        before.add(id, own)
        after.add(id, next)
        parts = changed
      }
      const count = Object.keys(after.recipes).length
      const step = {
        description: t('Automatic correction'),
        undo: () => inOrder(() => apply(before)),
        redo: () => inOrder(() => apply(after)),
      }
      if (count) {
        pushStep(step)
        apply(after)
      }

      // An angle cannot help there, but lines can.
      const converge = (id: string) =>
        action === 'auto_crop' &&
        found[id]?.converging === true &&
        !hasStraightLines(statesRef.current.get(id) ?? createDefaultQuickFixState())
      const one = ids.length === 1
      // Only what has arrived is reported as done.
      const saved = !count || one || (await save(Object.keys(after.recipes)))
      const unsaved = saved ? '' : ` ${t('They are not saved yet, Arciva tries again.')}`
      if (failure && !count) {
        notify(failure)
      } else if (!count) {
        const nothing =
          one && converge(ids[0])
            ? t('The photo is not tilted, but its walls run together. {hint}', { hint: LINES_HINT })
            : t('Arciva found no clear lines that are tilted. The photo stays as it is.')
        notify({
          message: !one
            ? t('There is nothing to correct in these photos.')
            : action !== 'auto_crop'
              ? t('There is nothing to correct in this photo.')
              : found[ids[0]].crop
                ? hasStraightLines(statesRef.current.get(ids[0]) ?? createDefaultQuickFixState())
                  ? straightAlready()
                  : t('The crop fits already.')
                : nothing,
        })
      } else if (!one) {
        const rest = Object.keys(found).length - count
        const others = rest ? ` ${t('{rest} did not need it.', { rest: formatNumber(rest) })}` : ''
        const left = failure ? ` ${failure.message}` : ''
        notify({
          ...failure,
          failed: !!failure || !saved,
          message: t('{value} corrected.', { value: countLabel(count) }) + others + left + unsaved,
          step,
        })
      } else if (action === 'auto_crop') {
        // It can go wrong, and an own crop is gone, so "Undo" is beside it.
        const { id, state } = after.first!
        const angle = `${formatNumber(Math.abs(state.crop.rotation))}°`
        const done = isUncropped(before.first!.state)
          ? t('Straightened by {angle}.', { angle })
          : t('Straightened by {angle}, in place of your crop.', { angle })
        notify({
          message: converge(id) ? `${done} ${t('Its walls run together.')} ${LINES_HINT}` : done,
          step,
        })
      } else if (!quiet) {
        notify({ message: t('Corrected: {parts}.', { parts: parts.join(', ') }), step })
      }
    },
    [apply, inOrder, notify, pushStep, save, statesRef, suggest]
  )

  /** `quiet` says nothing about a single photo that changed in plain sight. */
  return useCallback(
    function correct(ids: string[], action: QuickFixAction, quiet = false) {
      if (!ids.length || busyRef.current) return
      busyRef.current = true
      const retry = (missing: string[]) => correct(missing, action, quiet)
      inOrder(() => run(ids, action, quiet, retry).finally(() => (busyRef.current = false)))
    },
    [inOrder, run]
  )
}
