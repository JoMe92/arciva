import type { PointerEvent } from 'react'
import type { GradingWheel } from '../quickFixState'
import type { SliderEvents } from './QuickFixSlider'

/**
 * Hue by direction, saturation by distance from the middle. Only for the mouse and
 * fingers: the sliders below it do the same for the keyboard and screen readers.
 */
export function ColorWheel({
  hue,
  saturation,
  disabled,
  onChange,
  sliderEvents,
}: {
  hue: number
  saturation: number
  disabled: boolean
  onChange: (change: Pick<GradingWheel, 'hue' | 'saturation'>) => void
  sliderEvents: SliderEvents
}) {
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const x = (2 * (event.clientX - box.left)) / box.width - 1
    const y = (2 * (event.clientY - box.top)) / box.height - 1
    const angle = (Math.atan2(x, -y) * 180) / Math.PI
    onChange({
      hue: Math.round((angle + 360) % 360),
      saturation: Number(Math.min(1, Math.hypot(x, y)).toFixed(2)),
    })
  }
  const angle = (hue * Math.PI) / 180
  return (
    <div
      aria-hidden="true"
      data-testid="color-wheel"
      className={`color-wheel ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      {...sliderEvents}
      onPointerDown={(event) => {
        sliderEvents.onPointerDown?.(event)
        pick(event)
      }}
      onPointerMove={(event) => {
        if (event.buttons) pick(event)
      }}
    >
      <span
        className="color-wheel__mark"
        style={{
          left: `${50 + 50 * saturation * Math.sin(angle)}%`,
          top: `${50 - 50 * saturation * Math.cos(angle)}%`,
        }}
      />
    </div>
  )
}
