import React, { useEffect, useRef } from 'react'
import type { CropRect } from '../types'
import { moveFrame, resizeFrame, visibleFrame, type CropDraft, type CropHandle } from '../cropUtils'
import { focusIfLost } from '../../../shared/focus'
import { t } from '../../../shared/i18n'

/** Large enough for a finger. The visible marks are smaller. */
const TOUCH = 44
const KEY_STEP = 0.01

const HANDLES: { id: CropHandle; cursor: string; mark: string }[] = [
  { id: 'n', cursor: 'ns-resize', mark: 'h-1 w-7' },
  { id: 's', cursor: 'ns-resize', mark: 'h-1 w-7' },
  { id: 'w', cursor: 'ew-resize', mark: 'h-7 w-1' },
  { id: 'e', cursor: 'ew-resize', mark: 'h-7 w-1' },
  { id: 'nw', cursor: 'nwse-resize', mark: 'h-4 w-4 rounded-full' },
  { id: 'ne', cursor: 'nesw-resize', mark: 'h-4 w-4 rounded-full' },
  { id: 'sw', cursor: 'nesw-resize', mark: 'h-4 w-4 rounded-full' },
  { id: 'se', cursor: 'nwse-resize', mark: 'h-4 w-4 rounded-full' },
]

const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-KEY_STEP, 0],
  ArrowRight: [KEY_STEP, 0],
  ArrowUp: [0, -KEY_STEP],
  ArrowDown: [0, KEY_STEP],
}

type CropFrameProps = {
  /** Size of the photo on the screen. */
  width: number
  height: number
  draft: CropDraft
  onChange: (frame: CropRect) => void
}

export function CropFrame({ width, height, draft, onChange }: CropFrameProps) {
  const dragRef = useRef<{
    pointerId: number
    handle: CropHandle | 'move'
    x: number
    y: number
    frame: CropRect
  } | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  // "Crop photo" is gone now, and the arrow keys move the frame.
  useEffect(() => focusIfLost(frameRef.current), [])
  const frame = visibleFrame(draft)
  const box = {
    left: frame.x * width,
    top: frame.y * height,
    width: frame.width * width,
    height: frame.height * height,
  }

  const dragEvents = (handle: CropHandle | 'move') => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || dragRef.current) return
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      dragRef.current = {
        pointerId: event.pointerId,
        handle,
        x: event.clientX,
        y: event.clientY,
        frame,
      }
    },
    onPointerMove: (event: React.PointerEvent<HTMLElement>) => {
      const drag = dragRef.current
      if (drag?.pointerId !== event.pointerId) return
      const dx = (event.clientX - drag.x) / width
      const dy = (event.clientY - drag.y) / height
      onChange(
        drag.handle === 'move'
          ? moveFrame(draft, drag.frame, dx, dy)
          : resizeFrame(draft, drag.frame, drag.handle, dx, dy)
      )
    },
    onLostPointerCapture: (event: React.PointerEvent<HTMLElement>) => {
      if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null
    },
  })

  return (
    <>
      {/* Darkens everything outside the frame. */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute shadow-[0_0_0_9999px_rgba(0,0,0,0.55)]" style={box} />
      </div>
      <div
        ref={frameRef}
        role="group"
        tabIndex={0}
        aria-label={t('Crop frame. Arrow keys move it, Shift and arrow keys resize it.')}
        data-testid="crop-frame"
        className="absolute cursor-move touch-none outline outline-1 outline-white focus-visible:outline-2"
        style={box}
        onKeyDown={(event) => {
          const step = KEYS[event.key]
          if (!step) return
          event.preventDefault()
          event.stopPropagation()
          onChange(
            event.shiftKey
              ? resizeFrame(draft, frame, step[0] ? 'e' : 's', ...step)
              : moveFrame(draft, frame, ...step)
          )
        }}
        {...dragEvents('move')}
      >
        <div className="pointer-events-none absolute inset-y-0 left-1/3 right-1/3 border-x border-white/50" />
        <div className="pointer-events-none absolute inset-x-0 bottom-1/3 top-1/3 border-y border-white/50" />
        {HANDLES.map(({ id, cursor, mark }) => (
          <div
            key={id}
            data-crop-handle={id}
            className="absolute grid -translate-x-1/2 -translate-y-1/2 touch-none place-items-center"
            style={{
              width: TOUCH,
              height: TOUCH,
              left: id.includes('w') ? 0 : id.includes('e') ? '100%' : '50%',
              top: id.includes('n') ? 0 : id.includes('s') ? '100%' : '50%',
              cursor,
            }}
            {...dragEvents(id)}
          >
            <span className={`${mark} bg-white shadow-[0_0_3px_rgba(0,0,0,0.7)]`} />
          </div>
        ))}
      </div>
    </>
  )
}
