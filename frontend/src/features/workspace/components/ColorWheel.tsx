import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { flushSync } from 'react-dom'
import type { GradingWheel } from '../quickFixState'
import type { SliderEvents } from './QuickFixSlider'
import { t } from '../../../shared/i18n'

type Tint = Pick<GradingWheel, 'hue' | 'saturation'>

/** How far from the mark a mouse and a finger still hold it, in px. */
const REACH = { mouse: 12, finger: 24 }
const ARROWS: Record<string, [hue: number, saturation: number]> = {
  ArrowRight: [1, 0],
  ArrowLeft: [-1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
}

/** From the middle of the wheel, whose radius is 1. */
const placeOf = ({ hue, saturation }: Tint) => {
  const angle = (hue * Math.PI) / 180
  return { x: saturation * Math.sin(angle), y: -saturation * Math.cos(angle) }
}

/** Hue by direction, saturation by distance from the middle. */
export function ColorWheel({
  label,
  hue,
  saturation,
  disabled,
  onChange,
  sliderEvents,
}: {
  /** For screen readers: which color it is. */
  label: string
  hue: number
  saturation: number
  disabled: boolean
  onChange: (change: Tint) => void
  sliderEvents: SliderEvents
}) {
  /** The pointer that holds the mark, and the way from it to the mark. */
  const held = useRef<{ id: number; x: number; y: number } | null>(null)
  /** Where the mark was dragged to last. */
  const dragged = useRef<Tint | null>(null)
  const mark = placeOf({ hue, saturation })

  const pointIn = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    return {
      x: (2 * (event.clientX - box.left)) / box.width - 1,
      y: (2 * (event.clientY - box.top)) / box.height - 1,
      radius: box.width / 2,
    }
  }
  const moveTo = (x: number, y: number) => {
    const distance = Number(Math.min(1, Math.hypot(x, y)).toFixed(2))
    const angle = (Math.atan2(x, -y) * 180) / Math.PI
    // The middle has no direction, so the hue stays for the way back.
    const tint = { hue: distance ? Math.round(angle + 360) % 360 : hue, saturation: distance }
    dragged.current = tint
    onChange(tint)
  }

  const take = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || held.current || event.button !== 0) return
    // A number that is being entered counts now, before the color changes.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    const { x, y, radius } = pointIn(event)
    const way = { x: mark.x - x, y: mark.y - y }
    const reach = event.pointerType === 'touch' ? REACH.finger : REACH.mouse
    // Touching the mark holds it. Without this, the color would jump before it is moved.
    const near = Math.hypot(way.x, way.y) * radius <= reach
    held.current = { id: event.pointerId, ...(near ? way : { x: 0, y: 0 }) }
    sliderEvents.onPointerDown?.(event)
    if (!near) moveTo(x, y)
  }

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (held.current?.id !== event.pointerId) return
    const { x, y } = pointIn(event)
    moveTo(x + held.current.x, y + held.current.y)
  }

  const release = (event: PointerEvent<HTMLDivElement>, tell: SliderEvents['onPointerUp']) => {
    if (held.current?.id !== event.pointerId) return
    held.current = null
    const last = dragged.current
    dragged.current = null
    // What is told now is kept as it was drawn last. A slow device is not there yet.
    if (last) flushSync(() => onChange(last))
    tell?.(event)
  }

  const pressKey = (event: KeyboardEvent) => {
    const arrow = ARROWS[event.key]
    if (!arrow || disabled) return
    event.preventDefault()
    // The same keys move between the photos.
    event.stopPropagation()
    const step = event.shiftKey ? 10 : 1
    onChange({
      hue: (hue + arrow[0] * step + 360) % 360,
      saturation: Number(Math.max(0, Math.min(saturation + (arrow[1] * step) / 100, 1)).toFixed(2)),
    })
  }

  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hue)}
      aria-valuetext={t('Hue {hue}°, saturation {saturation}', {
        hue: Math.round(hue),
        saturation: Math.round(saturation * 100),
      })}
      aria-description={t('Left and right change the hue, up and down the saturation.')}
      className="color-wheel"
      onPointerDown={take}
      onPointerMove={drag}
      onPointerUp={(event) => release(event, sliderEvents.onPointerUp)}
      onPointerCancel={(event) => release(event, sliderEvents.onPointerCancel)}
      onBlur={sliderEvents.onBlur}
      onKeyDown={pressKey}
      onDoubleClick={() => {
        if (!disabled) onChange({ hue: 0, saturation: 0 })
      }}
      // Afterwards, the arrow keys belong to the photos, as after a slider.
      onMouseDown={(event) => event.preventDefault()}
    >
      <span
        className="color-wheel__mark"
        style={{ left: `${50 + 50 * mark.x}%`, top: `${50 + 50 * mark.y}%` }}
      />
    </div>
  )
}
