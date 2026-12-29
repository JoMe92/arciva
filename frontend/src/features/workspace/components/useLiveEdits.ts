import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { createShared } from '../../../shared/hooks/useShared'
import { useSteady } from '../../../shared/hooks/useSteady'
import {
  areQuickFixStatesEqual,
  cloneQuickFixState,
  keepSame,
  type QuickFixState,
} from '../quickFixState'
import { isSamePhoto, useHold } from './useHold'

type LiveEditsOptions = {
  /** The photo that all of this belongs to. */
  photoId: string | null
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
 * slider is released or rests, so that a drag is one step to undo. If another photo comes first,
 * they are saved for their own, and the rest of the drag changes nothing.
 */
export function useLiveEdits({
  photoId,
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
  const hold = useHold()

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
    if (disabled || hold.isOfOther(photoId)) return
    show(updater(cloneQuickFixState(live.get() ?? saved)))
    clearCommitTimeout()
    commitTimeoutRef.current = window.setTimeout(() => {
      commitTimeoutRef.current = null
      // A drag is one step to undo, also with a rest on the way.
      if (!hold.isActive()) commit()
    }, 350)
  })

  const letGo = useSteady(() => {
    clearCommitTimeout()
    commit()
  })

  const pressSlider = useSteady((event: PointerEvent<Element>) => {
    if (disabled) return
    hold.start(event.pointerId, photoId, letGo)
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Ignore if the browser does not support pointer capture on range inputs
    }
  })

  const releaseSlider = useSteady((event: PointerEvent<Element>) => {
    const { pointerId, currentTarget } = event
    if (!hold.end(pointerId)) return
    if (currentTarget.hasPointerCapture?.(pointerId)) {
      currentTarget.releasePointerCapture(pointerId)
    }
    letGo()
  })

  const leaveSlider = useSteady(() => {
    if (!hold.isActive()) letGo()
  })

  // What saves for the photo that was drawn last. The newest `onChange` is for the next one.
  const own = useRef({ photoId, stored, onChange })
  const saveOwn = useSteady(() => {
    const { stored: before, onChange: save } = own.current
    const draft = live.get()
    clearCommitTimeout()
    live.set(null)
    if (draft && before && !areQuickFixStatesEqual(draft, before))
      save(() => cloneQuickFixState(draft))
  })
  useLayoutEffect(() => {
    if (!isSamePhoto(own.current.photoId, photoId)) {
      saveOwn()
      tell(null)
    }
    own.current = { photoId, stored, onChange }
  })

  useEffect(() => {
    const draft = live.get()
    const goesOn = stored && draft && (areQuickFixStatesEqual(draft, stored) || hold.isActive())
    if (goesOn) tell(draft)
    else show(null)
  }, [hold, live, show, stored, tell])

  useEffect(() => {
    if (disabled) show(null)
  }, [disabled, show])

  useEffect(
    () => () => {
      saveOwn()
      tell(null)
    },
    [saveOwn, tell]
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
