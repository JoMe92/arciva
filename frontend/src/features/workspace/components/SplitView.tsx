import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { t } from '../../../shared/i18n'

type Box = { left: number; top: number; width: number; height: number }

/** The photo without edits on the left of a line that can be moved. */
export function SplitView({
  photo,
  viewerWidth,
  children,
}: {
  /** Where the photo is in the viewer. It may be larger than the viewer. */
  photo: Box
  viewerWidth: number
  /** The photo without edits. */
  children: ReactNode
}) {
  // A part of what can be seen, so that the line stays on the screen while zooming.
  const [part, setPart] = useState(0.5)
  const start = Math.max(0, photo.left)
  const shown = Math.max(1, Math.min(viewerWidth, photo.left + photo.width) - start)
  const line = start + part * shown

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const viewer = event.currentTarget.parentElement!.getBoundingClientRect()
    const next = (event.clientX - viewer.left - start) / shown
    setPart(Math.min(1, Math.max(0, next)))
  }
  const handleKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -0.05, ArrowRight: 0.05 }[event.key]
    if (!step) return
    event.preventDefault()
    // The arrow keys would open the next photo.
    event.stopPropagation()
    event.nativeEvent.stopImmediatePropagation()
    setPart((prev) => Math.min(1, Math.max(0, prev + step)))
  }

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="split-view">
      <div
        className="absolute"
        style={{
          ...photo,
          clipPath: `inset(0 ${Math.max(0, photo.left + photo.width - line)}px 0 0)`,
        }}
      >
        {children}
      </div>
      <span
        className="badge badge--photo absolute bottom-3 -translate-x-full"
        style={{ left: line - 8 }}
      >
        {t('Before')}
      </span>
      <span className="badge badge--photo absolute bottom-3" style={{ left: line + 8 }}>
        {t('After')}
      </span>
      <div
        role="slider"
        tabIndex={0}
        aria-label={t('Line between before and after')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(part * 100)}
        className="pointer-events-auto absolute inset-y-0 grid w-control -translate-x-1/2 cursor-ew-resize touch-none place-items-center outline-none focus-visible:bg-white/20"
        style={{ left: line }}
        onKeyDown={handleKey}
        onPointerDown={(event) => {
          event.stopPropagation()
          event.currentTarget.setPointerCapture?.(event.pointerId)
        }}
        onPointerMove={(event) => {
          event.stopPropagation()
          if (event.buttons) move(event)
        }}
        onPointerUp={(event) => event.stopPropagation()}
      >
        <span className="absolute inset-y-0 w-0.5 bg-on-photo shadow-raised" />
        <span
          aria-hidden="true"
          className="relative grid h-8 w-8 place-items-center rounded-full bg-on-photo text-photo-backdrop shadow-raised"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-5 w-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M8 8l-4 4 4 4M16 8l4 4-4 4M4 12h16" />
          </svg>
        </span>
      </div>
    </div>
  )
}
