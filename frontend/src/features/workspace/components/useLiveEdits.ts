import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { areQuickFixStatesEqual, cloneQuickFixState, type QuickFixState } from '../quickFixState'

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
  const [liveState, setLiveState] = useState<QuickFixState | null>(null)
  const liveStateRef = useRef<QuickFixState | null>(null)
  useEffect(() => {
    liveStateRef.current = liveState
  }, [liveState])
  const commitTimeoutRef = useRef<number | null>(null)
  const activePointerRef = useRef<number | null>(null)

  const change = (updater: (state: QuickFixState) => QuickFixState, description?: string) => {
    if (disabled) return
    onChange(updater, description)
  }

  const clearCommitTimeout = useCallback(() => {
    if (commitTimeoutRef.current !== null) {
      window.clearTimeout(commitTimeoutRef.current)
      commitTimeoutRef.current = null
    }
  }, [])

  const commitLiveState = useCallback(
    (resetDraft: boolean) => {
      if (disabled) return
      const draft = liveStateRef.current
      if (!draft || !stored) {
        if (resetDraft) setLiveState(null)
        return
      }
      if (areQuickFixStatesEqual(draft, stored)) {
        if (resetDraft) setLiveState(null)
        return
      }
      // The slider loses the focus right after it is released, before anything is rendered. That
      // must not save the same draft again, as a second step to undo.
      if (resetDraft) liveStateRef.current = null
      // The slider loses the focus right after it is released, before anything is rendered. That
      // must not save the same draft again, as a second step to undo.
      if (resetDraft) liveStateRef.current = null
      change(() => cloneQuickFixState(draft))
      if (resetDraft) setLiveState(null)
    },
    [disabled, change, stored]
  )

  const scheduleLiveCommit = useCallback(() => {
    if (disabled) return
    clearCommitTimeout()
    commitTimeoutRef.current = window.setTimeout(() => {
      commitTimeoutRef.current = null
      // A drag is one step to undo, also with a rest on the way.
      if (activePointerRef.current === null) commitLiveState(true)
    }, 350)
  }, [clearCommitTimeout, commitLiveState, disabled])

  useEffect(
    () => () => {
      clearCommitTimeout()
    },
    [clearCommitTimeout]
  )

  const slideWhole = useCallback(
    (updater: (draft: QuickFixState) => QuickFixState) => {
      if (disabled) return
      setLiveState((prev) => {
        const base = prev ? cloneQuickFixState(prev) : cloneQuickFixState(saved)
        return updater(base)
      })
      scheduleLiveCommit()
    },
    [disabled, saved, scheduleLiveCommit]
  )

  const handleSliderPointerDown = useCallback(
    (event: PointerEvent<Element>) => {
      if (disabled) return
      activePointerRef.current = event.pointerId
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch {
        // Ignore if the browser does not support pointer capture on range inputs
      }
    },
    [disabled]
  )

  const releasePointer = useCallback(
    (event?: PointerEvent<Element>) => {
      const pointerId = event?.pointerId
      if (typeof pointerId === 'number' && activePointerRef.current !== pointerId) return
      const target = event?.currentTarget
      if (typeof pointerId === 'number' && target?.hasPointerCapture?.(pointerId)) {
        target.releasePointerCapture(pointerId)
      }
      activePointerRef.current = null
      clearCommitTimeout()
      commitLiveState(true)
    },
    [clearCommitTimeout, commitLiveState]
  )

  const handleSliderBlur = useCallback(() => {
    if (activePointerRef.current !== null) return
    clearCommitTimeout()
    commitLiveState(true)
  }, [clearCommitTimeout, commitLiveState])

  const adjusting = Boolean(liveState && stored)

  useEffect(() => {
    onAdjustingChange?.(adjusting)
  }, [adjusting, onAdjustingChange])

  useEffect(() => {
    if (!onLiveStateChange) return
    if (!stored || !liveState) {
      onLiveStateChange(null)
      return
    }
    if (areQuickFixStatesEqual(liveState, stored)) {
      onLiveStateChange(null)
    } else {
      onLiveStateChange(liveState)
    }
  }, [liveState, onLiveStateChange, stored])

  useEffect(() => {
    if (!stored) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Drop any in-progress slider draft when the selection changes.
      setLiveState(null)
      return
    }
    const draft = liveStateRef.current
    if (draft && areQuickFixStatesEqual(draft, stored)) {
      return
    }
    if (activePointerRef.current !== null) return
    setLiveState(null)
  }, [stored])

  useEffect(() => {
    if (!disabled) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Controls are disabled, so discard any stale draft values.
    setLiveState(null)
    onLiveStateChange?.(null)
  }, [disabled, onLiveStateChange])

  const sliderEvents = {
    onPointerDown: handleSliderPointerDown,
    onPointerUp: (event: PointerEvent<Element>) => releasePointer(event),
    onPointerCancel: (event: PointerEvent<Element>) => releasePointer(event),
    onBlur: handleSliderBlur,
  }

  useEffect(
    () => () => {
      onLiveStateChange?.(null)
      onAdjustingChange?.(false)
    },
    [onAdjustingChange, onLiveStateChange]
  )

  return { whole: liveState ?? saved, change, slideWhole, sliderEvents }
}
