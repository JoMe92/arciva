import { useCallback, useRef, type RefObject } from 'react'
import { countLabel } from '../hub/utils'
import type { SuggestedAdjustments } from '../../shared/api/assets'
import { correctedParts, withSuggestion, type QuickFixAction } from './autoActions'
import { createDefaultQuickFixState, type QuickFixState } from './quickFixState'

/** Few enough for a quick answer, so a long selection shows progress. */
const BATCH = 24

type States = Record<string, QuickFixState>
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
  statesRef: RefObject<States>
  apply: (states: States) => void
  /** Returns whether the edits of these photos have arrived on the server. */
  save: (ids: string[]) => Promise<boolean>
  /** Runs a change after the ones that were asked for before it. */
  inOrder: (task: () => void | Promise<void>) => void
  notify: (notice: { message: string; failed?: boolean; step?: Step }) => void
  pushStep: (step: Step) => void
}) {
  const busyRef = useRef(false)

  const run = useCallback(
    async (ids: string[], action: QuickFixAction, quiet: boolean) => {
      const found: Record<string, SuggestedAdjustments> = {}
      let failed = false
      try {
        for (let start = 0; start < ids.length; start += BATCH) {
          if (ids.length > BATCH) {
            notify({ message: `Correcting photos: ${start} of ${ids.length}…` })
          }
          Object.assign(found, await suggest(ids.slice(start, start + BATCH)))
        }
      } catch (error) {
        console.error('Failed to analyse photos', error)
        failed = true
      }

      const before: States = {}
      const after: States = {}
      let parts: string[] = []
      for (const [id, suggestion] of Object.entries(found)) {
        const own = statesRef.current[id] ?? createDefaultQuickFixState()
        const next = withSuggestion(own, suggestion, action)
        const changed = correctedParts(own, next)
        if (!changed.length) continue
        before[id] = own
        after[id] = next
        parts = changed
      }
      const count = Object.keys(after).length
      const step = {
        description: 'Automatic correction',
        undo: () => inOrder(() => apply(before)),
        redo: () => inOrder(() => apply(after)),
      }
      if (count) {
        pushStep(step)
        apply(after)
      }

      const missed = ids.length - Object.keys(found).length
      const one = ids.length === 1
      // Only what has arrived is reported as done.
      const saved = !count || one || (await save(Object.keys(after)))
      const unsaved = saved ? '' : ' They are not saved yet, Arciva tries again.'
      const reason = failed ? ' Please check your connection and try again.' : ''
      if (missed && !count) {
        const which = one ? 'The photo' : countLabel(missed)
        notify({ message: `${which} could not be analysed.${reason}` })
      } else if (!count) {
        notify({
          message: `There is nothing to correct in ${one ? 'this photo' : 'these photos'}.`,
        })
      } else if (!one) {
        const rest = ids.length - count - missed
        const others = rest ? ` ${rest} did not need it.` : ''
        const left = missed ? ` ${missed} could not be analysed.${reason}` : ''
        notify({ message: `${countLabel(count)} corrected.${others}${left}${unsaved}`, step })
      } else if (!quiet) {
        notify({ message: `Corrected: ${parts.join(', ')}.`, step })
      }
    },
    [apply, inOrder, notify, pushStep, save, statesRef, suggest]
  )

  /** `quiet` says nothing about a single photo that changed in plain sight. */
  return useCallback(
    (ids: string[], action: QuickFixAction, quiet = false) => {
      if (!ids.length || busyRef.current) return
      busyRef.current = true
      inOrder(() => run(ids, action, quiet).finally(() => (busyRef.current = false)))
    },
    [inOrder, run]
  )
}
