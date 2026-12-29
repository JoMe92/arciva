import { useLayoutEffect, useRef, useState } from 'react'
import type { CreationItem, CreationPage, CreationSize } from '../../shared/api/creations'
import { isDeleteKey } from '../../shared/keyboard'
import { itemAt, itemName, moveItem, resizeItem, type Corner, type Guides } from './document'
import PageView, { placeStyle } from './PageView'

/** So near, in pixels of the screen, an edge meets a line. */
const REACH = 6
/** A finger never holds still. */
const STILL = 4
const CORNERS: (Corner & { name: string; cursor: string })[] = [
  { name: 'top left', right: false, bottom: false, cursor: 'nwse-resize' },
  { name: 'top right', right: true, bottom: false, cursor: 'nesw-resize' },
  { name: 'bottom left', right: false, bottom: true, cursor: 'nesw-resize' },
  { name: 'bottom right', right: true, bottom: true, cursor: 'nwse-resize' },
]
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

type Gesture = {
  pointer: number
  x: number
  y: number
  /** Units of the page for each pixel of the screen. */
  units: number
  item: CreationItem
  index: number
  corner: Corner | null
  /** On another item than the chosen one, a tap chooses it. */
  tapped: number
  started: boolean
  step: string
}

/** The page with everything that can be moved on it. */
export default function Stage({
  size,
  page,
  pictures,
  missing,
  names,
  chosen,
  covered,
  onWidth,
  onChoose,
  onChange,
  onRemove,
}: {
  size: CreationSize
  page: CreationPage
  pictures: Record<string, string | null | undefined>
  missing: string[]
  /** Names of the photos, for screen readers. */
  names: Record<string, string>
  /** Index of the chosen item, or null. */
  chosen: number | null
  /** What other apps cover, as fractions of the height. */
  covered?: { top: number; bottom: number }
  onWidth: (width: number) => void
  onChoose: (index: number | null) => void
  /** Changes with the same `step` are undone together. */
  onChange: (index: number, item: CreationItem, step: string) => void
  onRemove: (index: number) => void
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const count = useRef(0)
  const [guides, setGuides] = useState<Guides>({})

  useLayoutEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    const observer = new ResizeObserver(([entry]) => onWidth(entry.contentRect.width))
    observer.observe(frame)
    return () => observer.disconnect()
  }, [onWidth])

  const begin = (event: React.PointerEvent, index: number, corner: Corner | null = null) => {
    if (event.button !== 0 || gesture.current || !frameRef.current) return
    event.stopPropagation()
    const frame = frameRef.current.getBoundingClientRect()
    const units = size.width / frame.width
    const at = itemAt(
      page.items,
      (event.clientX - frame.left) * units,
      (event.clientY - frame.top) * units
    )
    count.current += 1
    gesture.current = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      units,
      item: page.items[index],
      index,
      corner,
      // Tapping the extended target still chooses the small item. A second tap can
      // reach the uppermost item, even though we paint the selection above it.
      tapped: corner || index !== chosen || at < 0 ? index : at,
      started: false,
      step: `gesture ${count.current}`,
    }
    event.currentTarget.setPointerCapture?.(event.pointerId)
    if (chosen !== index) onChoose(index)
  }

  const move = (event: React.PointerEvent) => {
    const now = gesture.current
    if (!now || now.pointer !== event.pointerId) return
    const [x, y] = [event.clientX - now.x, event.clientY - now.y]
    if (!now.started && Math.hypot(x, y) < STILL) return
    now.started = true
    const by = { x: x * now.units, y: y * now.units }
    const others = page.items.filter((_, index) => index !== now.index)
    // With Alt, nothing pulls at the edges.
    const reach = event.altKey ? 0 : REACH * now.units
    const next = now.corner
      ? resizeItem(now.item, now.corner, by, size, others, { reach, keep: event.shiftKey })
      : moveItem(now.item, by, size, others, reach)
    setGuides(next.guides)
    onChange(now.index, next.item, now.step)
  }

  const end = (event: React.PointerEvent) => {
    const now = gesture.current
    if (!now || now.pointer !== event.pointerId) return
    gesture.current = null
    setGuides({})
    if (!now.started && event.type === 'pointerup' && now.tapped !== now.index) onChoose(now.tapped)
  }

  const handlers = { onPointerMove: move, onPointerUp: end, onPointerCancel: end }

  const press = (event: React.KeyboardEvent, index: number) => {
    const arrow = ARROWS[event.key]
    if (arrow && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const far = event.shiftKey ? 10 : 1
      const by = { x: arrow[0] * far, y: arrow[1] * far }
      onChange(index, moveItem(page.items[index], by, size).item, `arrows ${index}`)
    } else if (isDeleteKey(event.key)) {
      event.preventDefault()
      onRemove(index)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      onChoose(null)
    }
  }

  const item = chosen === null ? undefined : page.items[chosen]
  return (
    <div
      className="flex h-full w-full items-center justify-center overflow-hidden p-[24px] select-none"
      style={{ containerType: 'size' }}
      onPointerDown={() => onChoose(null)}
    >
      <div
        ref={frameRef}
        className="relative flex-none touch-none shadow-md"
        style={{
          width: `min(100cqw, 100cqh * ${size.width / size.height})`,
          aspectRatio: `${size.width} / ${size.height}`,
        }}
      >
        <PageView size={size} page={page} pictures={pictures} missing={missing} />
        {covered ? (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {(['top', 'bottom'] as const).map((side) => (
              <div
                key={side}
                className={`absolute inset-x-0 border-dashed border-on-photo bg-photo-control ${
                  side === 'top' ? 'top-0 border-b' : 'bottom-0 border-t'
                }`}
                style={{ height: `${covered[side] * 100}%` }}
              />
            ))}
          </div>
        ) : null}
        {page.items.map((entry, index) => (
          <button
            key={index}
            type="button"
            aria-pressed={index === chosen}
            aria-label={itemName(entry, names)}
            onClick={(event) => {
              if (event.detail === 0) onChoose(index)
            }}
            onFocus={({ currentTarget }) => {
              // Reached with the keyboard. A pointer has chosen it already.
              if (!gesture.current && currentTarget.matches(':focus-visible')) onChoose(index)
            }}
            onKeyDown={(event) => press(event, index)}
            onPointerDown={(event) => begin(event, index)}
            {...handlers}
            className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-move touch-none pointer-coarse:min-h-[44px] pointer-coarse:min-w-[44px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              index === chosen ? 'z-10' : ''
            }`}
            style={placeStyle(
              { ...entry, x: entry.x + entry.width / 2, y: entry.y + entry.height / 2 },
              size
            )}
          />
        ))}
        {item && chosen !== null ? (
          <div
            className="draft-handles pointer-events-none absolute z-20 outline-2 outline-primary"
            style={placeStyle(item, size)}
            data-testid="handles"
          >
            {CORNERS.map(({ name, cursor, ...corner }) => (
              // The fields for width and height do the same with the keyboard.
              <div
                key={name}
                data-corner={name}
                aria-hidden="true"
                onPointerDown={(event) => begin(event, chosen, corner)}
                {...handlers}
                className={`pointer-events-auto absolute flex h-8 w-8 touch-none items-center justify-center pointer-coarse:h-[44px] pointer-coarse:w-[44px] ${
                  corner.right ? 'right-0 translate-x-1/2' : 'left-0 -translate-x-1/2'
                } ${corner.bottom ? 'bottom-0 translate-y-1/2' : 'top-0 -translate-y-1/2'}`}
                style={{ cursor }}
              >
                <span className="h-3.5 w-3.5 rounded-full border-2 border-primary bg-surface" />
              </div>
            ))}
          </div>
        ) : null}
        {guides.x !== undefined ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 z-20 w-px bg-primary"
            style={{ left: `${(guides.x / size.width) * 100}%` }}
          />
        ) : null}
        {guides.y !== undefined ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 z-20 h-px bg-primary"
            style={{ top: `${(guides.y / size.height) * 100}%` }}
          />
        ) : null}
      </div>
    </div>
  )
}
