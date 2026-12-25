import type { KeyboardEvent, PointerEvent } from 'react'
import {
  DEFAULT_WIDTH,
  MIN_WIDTH,
  setAgentWidth,
  useAgentWidth,
  useMaxAgentWidth,
} from './agentSize'
import { t } from '../../shared/i18n'

const STEP = 24

/** The left edge of the chat. */
export default function ResizeHandle() {
  const width = useAgentWidth()
  const max = useMaxAgentWidth()

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    // Else the browser may select text or drag a picture instead, which ends the resizing.
    event.preventDefault()
    const handle = event.currentTarget
    handle.focus({ preventScroll: true })
    const start = event.clientX + width
    handle.setPointerCapture?.(event.pointerId)
    const move = (next: globalThis.PointerEvent) => setAgentWidth(start - next.clientX)
    const end = () => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }
  const press = (event: KeyboardEvent) => {
    const next = {
      ArrowLeft: width + STEP,
      ArrowRight: width - STEP,
      Home: MIN_WIDTH,
      End: max,
    }[event.key]
    if (next === undefined) return
    event.preventDefault()
    setAgentWidth(next)
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('Resize assistant')}
      title={t('Drag to resize, double-click to reset')}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={max}
      aria-valuenow={width}
      aria-valuetext={t('{width} pixels', { width })}
      tabIndex={0}
      onPointerDown={drag}
      onDoubleClick={() => setAgentWidth(DEFAULT_WIDTH)}
      onKeyDown={press}
      className="group absolute inset-y-0 left-0 z-10 flex w-3 cursor-col-resize touch-none select-none items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
    >
      <span
        aria-hidden="true"
        className="h-10 w-0.5 rounded-full bg-border-strong transition-colors group-hover:bg-text-muted"
      />
    </div>
  )
}
