import { useCallback, useLayoutEffect, useState } from 'react'
import { isTouchDevice } from '../../../shared/photoFiles'

/** The area in which the tools scroll, and how large its texts and buttons are. */
export type WheelRoom = { width: number; height: number; scale: number; touch: boolean }

/**
 * How the four wheels stand: `full` with their brightness, `below` and `beside` in two columns
 * with the name there, `row` all in one line.
 */
export type WheelForm = 'full' | 'below' | 'beside' | 'row'

export type WheelLayout = {
  form: WheelForm
  /** Across a small wheel, in px. */
  small: number
  large: {
    /**
     * Where the name, the numbers and the brightness are. `low` is beside the wheel too, with
     * fewer lines.
     */
    controls: 'below' | 'beside' | 'low'
    wheel: number
    /** Of all of it, in px. */
    height: number
  }
}

const GAP = 12
/** Larger ones help nobody to find a color. */
const LARGEST = { small: 144, large: 288, largeOnTouch: 240 }
/** No finger could use less. The tools scroll instead. */
const SMALLEST = 64

/**
 * The largest wheels with which all four are in sight together, and the same for a large one
 * with its controls (LAY-20). Without a known height, there is room for everything.
 */
export function wheelLayout({ width, height, scale, touch }: WheelRoom): WheelLayout {
  const known = height || Infinity
  const row = (touch ? 44 : 36) * scale + 4
  const brightness = (touch ? 80 : 42) * scale
  const title = 64 * scale
  const room = known - title
  const column = (width - GAP) / 2
  const limited = (size: number, most: number) =>
    Math.floor(Math.max(SMALLEST, Math.min(size, most)))

  const fullSize = Math.min(column, LARGEST.small, (room - 16) / 2 - row - brightness)
  const forms: [WheelForm, number][] = [
    ['below', Math.min(column, (room - GAP) / 2 - row)],
    // Beside a wheel are its name and its reset, one below the other.
    ['beside', 2 * row <= (room - GAP) / 2 ? Math.min(column - 76 * scale, (room - GAP) / 2) : 0],
    ['row', Math.min((width - 3 * GAP) / 4, room - row)],
  ]
  // With large text, the sign for enlarging would take the room of the name.
  const isFull = scale <= 1.25 && fullSize >= Math.min(column, 112)
  const largest = forms.reduce((best, next) => (next[1] > best[1] ? next : best))
  // With large text, nothing fits. Then the tools scroll, and the names stay whole.
  const isScrolled = scale > 1.25 && largest[1] < SMALLEST
  const [form, small]: [WheelForm, number] = isFull
    ? ['full', fullSize]
    : isScrolled
      ? ['below', Math.min(column, 112)]
      : // Too low for all, so the lowest one.
        largest[1] < SMALLEST
        ? ['row', forms[2][1]]
        : largest

  // The title may leave: this block is scrolled to the top.
  const roomForLarge = known - 16
  const most = touch ? LARGEST.largeOnTouch : LARGEST.large
  const line = (touch ? 44 : 36) * scale
  const stacked = 52 * scale
  // Its name, all wheels, the numbers and the brightness, one below the other.
  const besideHeight = 20 * scale + line + stacked + brightness
  // The name shares its line. Beside each other, the numbers would be too small for fingers.
  const lowHeight = line + (touch ? stacked : 28 * scale) + brightness
  const isLow = besideHeight > known - 8
  const controls = 2 * row + 16 * scale + brightness
  // Beside it, a finger needs room to scroll the tools.
  const below = Math.min(width - (touch ? 2 * 44 : 0), roomForLarge - controls + 16 * scale)
  const beside = Math.min(width - GAP - 176 * scale, roomForLarge)
  const isBelow = isScrolled || below >= Math.min(beside, most)
  const wheel = isScrolled ? 144 : limited(isBelow ? below : beside, most)
  return {
    form,
    small: limited(small, LARGEST.small),
    large: {
      controls: isBelow ? 'below' : isLow ? 'low' : 'beside',
      wheel,
      height: Math.ceil(
        isBelow ? wheel + controls - 16 * scale : Math.max(wheel, isLow ? lowHeight : besideHeight)
      ),
    },
  }
}

/** The layout for the place of an element, which follows the size of the area around it. */
export function useWheelLayout(): [(element: HTMLElement | null) => void, WheelLayout] {
  const [element, setElement] = useState<HTMLElement | null>(null)
  const [room, setRoom] = useState<WheelRoom>({ width: 288, height: 0, scale: 1, touch: false })
  useLayoutEffect(() => {
    if (!element) return
    let area = element.parentElement
    while (area && !/auto|scroll/.test(getComputedStyle(area).overflowY)) area = area.parentElement
    const measure = () => {
      const next = {
        width: element.clientWidth || 288,
        height: area?.clientHeight ?? 0,
        scale: (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16,
        touch: isTouchDevice(),
      }
      setRoom((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    if (area) observer.observe(area)
    return () => observer.disconnect()
  }, [element])
  return [useCallback((next) => setElement(next), []), wheelLayout(room)]
}
