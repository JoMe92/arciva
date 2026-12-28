import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { createShared } from '../../../shared/hooks/useShared'
import { useSteady } from '../../../shared/hooks/useSteady'
import {
  areQuickFixStatesEqual,
  cloneQuickFixState,
  keepSame,
  type QuickFixState,
} from '../quickFixState'

type LiveEditsOptions = {
  /** The edits as they are saved, or null without a photo. */
  stored: QuickFixState | null
  /** The same, with the edits of an unchanged photo instead of null. */
  saved: QuickFixState
  disabled: boolean
  /** `description` names the step to undo. */
  onChange: (updater: (prev: QuickFixState) => QuickFixState, description?: string) => void
  onLiveStateChange?: (state: QuickFixState | null) => void
  onAdjustingChange?: (isAdjusting: boolean) => void
}

/**
 * The edits while a slider is moved. The photo shows them at once, but they are saved only when the
 * slider is released or rests, so that a drag is one step to undo.
 */
export function useLiveEdits({
  stored,
  saved,
  disabled,
  onChange,
  onLiveStateChange,
  onAdjustingChange,
}: LiveEditsOptions) {
  // Not a state of the panel, which would draw all of its tools with every movement.
  const [live] = useState(() => createShared<QuickFixState | null>(null))
  const commitTimeoutRef = useRef<number | null>(null)
  const activePointerRef = useRef<number | null>(null)

  const tell = useSteady((draft: QuickFixState | null) => {
    const adjusting = Boolean(draft && stored)
    onAdjustingChange?.(adjusting)
    onLiveStateChange?.(adjusting && !areQuickFixStatesEqual(draft, stored) ? draft : null)
  })
  const show = useSteady((next: QuickFixState | null) => {
    live.set(next && keepSame(live.get() ?? saved, next))
    tell(live.get())
  })

  const change = useSteady(
    (updater: (state: QuickFixState) => QuickFixState, description?: string) => {
      if (!disabled) onChange(updater, description)
    }
  )

  const clearCommitTimeout = useSteady(() => {
    if (commitTimeoutRef.current !== null) {
      window.clearTimeout(commitTimeoutRef.current)
      commitTimeoutRef.current = null
    }
  })

  const commit = useSteady(() => {
    if (disabled) return
    const draft = live.get()
    if (draft && stored && !areQuickFixStatesEqual(draft, stored))
      onChange(() => cloneQuickFixState(draft))
    show(null)
  })

  const slideWhole = useSteady((updater: (draft: QuickFixState) => QuickFixState) => {
    if (disabled) return
    show(updater(cloneQuickFixState(live.get() ?? saved)))
    clearCommitTimeout()
    commitTimeoutRef.current = window.setTimeout(() => {
      commitTimeoutRef.current = null
      // A drag is one step to undo, also with a rest on the way.
      if (activePointerRef.current === null) commit()
    }, 350)
  })

  const pressSlider = useSteady((event: PointerEvent<Element>) => {
    if (disabled) return
    activePointerRef.current = event.pointerId
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Ignore if the browser does not support pointer capture on range inputs
    }
  })

  const releaseSlider = useSteady((event: PointerEvent<Element>) => {
    const { pointerId, currentTarget } = event
    if (activePointerRef.current !== pointerId) return
    if (currentTarget.hasPointerCapture?.(pointerId)) {
      currentTarget.releasePointerCapture(pointerId)
    }
    activePointerRef.current = null
    clearCommitTimeout()
    commit()
  })

  const leaveSlider = useSteady(() => {
    if (activePointerRef.current !== null) return
    clearCommitTimeout()
    commit()
  })

  useEffect(() => {
    const draft = live.get()
    const goesOn =
      stored &&
      draft &&
      (areQuickFixStatesEqual(draft, stored) || activePointerRef.current !== null)
    if (goesOn) tell(draft)
    else show(null)
  }, [live, show, stored, tell])

  useEffect(() => {
    if (disabled) show(null)
  }, [disabled, show])

  useEffect(
    () => () => {
      clearCommitTimeout()
      tell(null)
    },
    [clearCommitTimeout, tell]
  )

  const sliderEvents = useMemo(
    () => ({
      onPointerDown: pressSlider,
      onPointerUp: releaseSlider,
      onPointerCancel: releaseSlider,
      onBlur: leaveSlider,
    }),
    [leaveSlider, pressSlider, releaseSlider]
  )

  return { live, change, slideWhole, sliderEvents }
}
