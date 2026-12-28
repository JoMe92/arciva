import React, { useEffect, useRef, useState } from 'react'
import type { QuickFixState } from '../quickFixState'
import type { PhotoSource, QuickFixAdjustments } from '../worker/client'
import {
  brushRadius,
  extendStroke,
  penStrength,
  pressStroke,
  startStroke,
  strokePath,
  type BrushSettings,
} from './brush'
import { shared, type Box } from './besidePlace'
import { isDust, middleOf } from './dust'
import { hintOf } from './hints'
import { createMaskPart, isReversed, partOfTool } from './layerState'
import { MaskShade } from './MaskShade'
import type { PhotoMap } from './photoMap'
import type {
  LinearMask,
  MaskPart,
  MaskType,
  Position,
  RadialMask,
  RetouchStep,
  Stroke,
} from './types'
import { useToolFocus } from './toolFocus'
import type { LocalEdits, PhotoTool } from './useLocalEdits'
import { WorkOnPhoto } from './WorkOnPhoto'
import { t } from '../../../shared/i18n'

/** Large enough for a finger. The visible marks are smaller. */
export const TOUCH = 44
/** How long the brush is shown after it has changed. */
const PREVIEW_MS = 900
const HALO = 'drop-shadow(0 0 1.5px rgba(0,0,0,0.9))'

type OverlayProps = {
  /** Size of the finished photo on the screen. */
  width: number
  height: number
  map: PhotoMap
  /** With changes that are not saved yet. */
  state: QuickFixState
  adjustments: QuickFixAdjustments | null
  source: PhotoSource
  local: LocalEdits
  /** The area in which the photo is seen, from the top left of the photo. */
  viewer: Box
  /** A slider is moving, whose effect should be seen. */
  adjusting: boolean
}

/** The tool of the panel on the photo itself: handles, the brush, and the mask in color. */
export function PhotoToolOverlay(props: OverlayProps) {
  const { width, height, map, state, adjustments, source, local, viewer, adjusting } = props
  const { tool } = local
  const layerIndex = state.layers.findIndex(({ id }) => id === local.layer?.id)
  const layer = state.layers[layerIndex]
  const partIndex = tool?.type === 'mask' ? tool.part : -1
  const part = tool?.type === 'mask' ? partOfTool(layer?.mask, tool) : undefined
  const retouching =
    tool !== null && !['mask', 'object', 'place', 'point', 'film', 'tone'].includes(tool.type)
  const removing = tool?.type === 'remove' && local.removeBy === 'object'
  const tapping = part?.type === 'image' || tool?.type === 'object' || removing
  const change = (next: MaskPart, done: boolean) => local.changePart(partIndex, next, done)

  return (
    <div
      className="absolute inset-0"
      data-testid="photo-tool"
      role="group"
      aria-label={t('Photo')}
      // Takes the focus back from a message that closes.
      tabIndex={-1}
    >
      {local.showMask && layer && adjustments && !adjusting ? (
        <MaskShade
          source={source}
          adjustments={adjustments}
          index={layerIndex}
          color={local.display.color}
        />
      ) : null}
      {local.part?.type === 'brush' || (retouching && !removing) ? <BrushArea {...props} /> : null}
      {part?.type === 'color' ||
      tool?.type === 'point' ||
      tool?.type === 'film' ||
      tool?.type === 'tone' ? (
        <TapArea
          {...{ width, height, map, viewer }}
          tool={part?.type === 'color' ? 'color' : 'other'}
          label={
            tool?.type === 'film'
              ? tool.end === 'black'
                ? t('Choose a place that becomes black')
                : t('Choose a place that becomes white')
              : tool?.type === 'tone'
                ? t('Choose the brightness of a place in the photo')
                : t('Choose the color of a place in the photo')
          }
          onTap={(place) => {
            if (tool?.type === 'film') local.pickFilmEnd(place)
            else if (tool?.type === 'tone') local.pickTone(place)
            else if (tool?.type === 'point') local.pickPointColor(place)
            else local.pickColor(partIndex, place)
          }}
        />
      ) : null}
      {tapping ? (
        <TapArea
          {...{ width, height, map, viewer }}
          tool={removing ? 'other' : 'image'}
          label={removing ? t('Remove the object at a place') : t('Choose the object at a place')}
          busy={local.working}
          onTap={(place) => {
            if (removing) local.remove(place)
            else local.pickObject(place)
          }}
        />
      ) : null}
      {tool?.type === 'place' ? <PlaceArea {...props} {...tool} /> : null}
      {part?.type === 'image' ? (
        <Points {...{ map, width, height }} points={local.points} reversed={isReversed(part)} />
      ) : null}
      {part?.type === 'linear' ? <LinearHandles {...{ part, map, width, height, change }} /> : null}
      {part?.type === 'radial' ? <RadialHandles {...{ part, map, width, height, change }} /> : null}
      {retouching ? <RepairMarks {...props} /> : null}
      <ToolHint {...{ width, height, local, viewer }} />
      <WorkOnPhoto {...{ map, width, height, local, viewer }} />
    </div>
  )
}

/** One sentence on the photo: that nothing of the layer is seen, or what the tool waits for. */
function ToolHint({
  local,
  viewer,
  width,
  height,
}: Pick<OverlayProps, 'local' | 'viewer' | 'width' | 'height'>) {
  const { layer, works, failure } = local
  const hidden = layer && !layer.enabled
  const hint = works.length || failure ? null : hidden ? t('This layer is hidden.') : hintOf(local)
  const seen = shared({ left: 0, top: 0, right: width, bottom: height }, viewer)
  if (!hint || !seen) return null
  return (
    <div
      data-testid="tool-hint"
      className="photo-hint"
      style={{
        left: (seen.left + seen.right) / 2,
        // The buttons for comparing are at the top.
        bottom: height - seen.bottom + 12,
        maxWidth: viewer.right - viewer.left - 16,
      }}
    >
      <p role="status">{hint}</p>
      {hidden ? (
        <button
          type="button"
          className="photo-hint__action"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() =>
            local.changeLayer(
              layer.id,
              (prev) => ({ ...prev, enabled: true }),
              t('Show or hide layer')
            )
          }
        >
          {t('Show')}
        </button>
      ) : null}
    </div>
  )
}

/**
 * Takes a tap at a place of the photo. With the keyboard, a cross is moved with the arrow keys,
 * and Enter taps there.
 */
function TapArea({
  width,
  height,
  map,
  viewer,
  tool,
  label,
  busy = false,
  onTap,
}: FrameProps & {
  viewer: Box
  tool: MaskType | 'other'
  label: string
  busy?: boolean
  onTap: (place: Position) => void
}) {
  const areaRef = useRef<HTMLDivElement>(null)
  useToolFocus(areaRef, tool)
  const seen = shared({ left: 0, top: 0, right: width, bottom: height }, viewer)
  const [moved, setMoved] = useState<Position | null>(null)
  const at: Position = moved ?? [
    seen ? (seen.left + seen.right) / 2 / width : 0.5,
    seen ? (seen.top + seen.bottom) / 2 / height : 0.5,
  ]
  const tap = (place: Position) => {
    if (!busy) onTap(map.toPhoto(...place))
  }
  return (
    <div
      ref={areaRef}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-description={t('Move the cross with the arrow keys and press Enter.')}
      aria-busy={busy}
      className={`tap-area ${busy ? 'cursor-wait' : 'cursor-crosshair'}`}
      onClick={(event) => {
        const box = event.currentTarget.getBoundingClientRect()
        tap([(event.clientX - box.left) / width, (event.clientY - box.top) / height])
      }}
      onKeyDown={(event) => {
        const step = STEPS[event.key]
        if (!step && event.key !== 'Enter' && event.key !== ' ') return
        // The arrow keys of the page show other photos.
        event.preventDefault()
        event.stopPropagation()
        if (!step) return tap(at)
        const far = event.shiftKey ? 0.05 : 0.01
        const inside = (value: number) => Math.max(0, Math.min(value, 1))
        setMoved([inside(at[0] + far * step[0]), inside(at[1] + far * step[1])])
      }}
    >
      <svg
        viewBox="-16 -16 32 32"
        className="tap-area__cross"
        style={{ left: at[0] * width, top: at[1] * height }}
        aria-hidden="true"
      >
        <path d="M-15 0H-4M4 0H15M0-15V-4M0 4V15" />
      </svg>
    </div>
  )
}

/** Where an arrow key moves something on the photo. */
const STEPS: Record<string, Position> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

export type FrameProps = { map: PhotoMap; width: number; height: number }

export const screenOf = ({ map, width, height }: FrameProps, [u, v]: Position): Position => {
  const [x, y] = map.toFrame(u, v)
  return [x * width, y * height]
}

export function Lines({
  width,
  height,
  children,
}: {
  width: number
  height: number
  children: React.ReactNode
}) {
  return (
    <svg
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0 overflow-visible"
      fill="none"
      stroke="white"
      strokeWidth="1.5"
      style={{ filter: HALO }}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

/** Where an object was tapped, and whether the layer covers more or less since then. */
function Points({
  points,
  reversed,
  ...frame
}: FrameProps & {
  points: LocalEdits['points']
  /** The object is what the layer leaves out. */
  reversed: boolean
}) {
  return points.map(({ x, y, keep }, index) => {
    const adds = keep !== reversed
    const [left, top] = screenOf(frame, [x, y])
    return (
      <span
        key={index}
        aria-hidden="true"
        className={`pointer-events-none absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-white text-xs font-bold leading-none text-white ${
          adds ? 'bg-[var(--focus-ring,#1A73E8)]' : 'bg-black/70'
        }`}
        style={{ left, top }}
      >
        {adds ? '+' : '−'}
      </span>
    )
  })
}

/** A round mark that can be dragged, also with the arrow keys. */
export function Handle({
  at,
  frame,
  label,
  onMove,
  active = true,
  small = false,
  size = small ? 28 : TOUCH,
  bare = false,
  first,
  step = 0.01,
  onPress,
  onRemove,
  untouched = false,
}: {
  at: Position
  frame: FrameProps
  label: string
  /** The new place in the photo. */
  onMove?: (to: Position, done: boolean) => void
  active?: boolean
  small?: boolean
  /** Of what can be tapped, in pixels of the screen. */
  size?: number
  /** Something else is the mark, which a dot would hide. */
  bare?: boolean
  /** The tool that begins with this handle. */
  first?: MaskType
  /** How far an arrow key moves it, as a part of the photo. With Shift, five times as far. */
  step?: number
  /** With the key Delete. */
  onRemove?: () => void
  /** The pointer goes through to what is below. The keyboard still reaches it. */
  untouched?: boolean
  /** Only chooses it. Two fingers on it zoom, as anywhere else on the photo. */
  onPress?: () => void
}) {
  const dragRef = useRef<{ id: number; dx: number; dy: number; moved: boolean } | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  useToolFocus(buttonRef, first)
  const [left, top] = screenOf(frame, at)
  if (!Number.isFinite(left) || !Number.isFinite(top)) return null
  const place = (event: React.PointerEvent<HTMLElement>): Position => {
    const box = event.currentTarget.parentElement!.getBoundingClientRect()
    const { dx, dy } = dragRef.current!
    const [x, y] = [event.clientX - box.left - dx, event.clientY - box.top - dy]
    return frame.map.toPhoto(x / frame.width, y / frame.height)
  }
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={label}
      title={label}
      className="absolute grid -translate-x-1/2 -translate-y-1/2 cursor-move touch-none place-items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      style={{
        left,
        top,
        width: size,
        height: size,
        // Above other handles at the same place, if this one was chosen.
        zIndex: active ? 1 : undefined,
        pointerEvents: untouched ? 'none' : undefined,
      }}
      onClick={(event) => {
        event.stopPropagation()
        onPress?.()
      }}
      onKeyDown={(event) => {
        if (onRemove && (event.key === 'Delete' || event.key === 'Backspace')) {
          event.preventDefault()
          event.stopPropagation()
          return onRemove()
        }
        const move = STEPS[event.key]
        if (!move) return
        const far = (event.shiftKey ? 5 : 1) * step
        // The arrow keys of the page show other photos.
        event.preventDefault()
        event.stopPropagation()
        const [x, y] = frame.map.toFrame(...at)
        onMove?.(frame.map.toPhoto(x + far * move[0], y + far * move[1]), true)
      }}
      onPointerDown={(event) => {
        if (event.button !== 0 || dragRef.current || !onMove) return
        event.stopPropagation()
        const box = event.currentTarget.parentElement!.getBoundingClientRect()
        dragRef.current = {
          id: event.pointerId,
          dx: event.clientX - box.left - left,
          dy: event.clientY - box.top - top,
          moved: false,
        }
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (dragRef.current?.id !== event.pointerId || !onMove) return
        dragRef.current.moved = true
        onMove(place(event), false)
      }}
      onPointerUp={(event) => {
        if (dragRef.current?.id !== event.pointerId) return
        if (dragRef.current.moved) onMove?.(place(event), true)
        dragRef.current = null
      }}
      onPointerCancel={(event) => {
        if (dragRef.current?.id !== event.pointerId) return
        if (dragRef.current.moved) onMove?.(at, true)
        dragRef.current = null
      }}
    >
      {bare ? null : (
        <span
          className={`rounded-full border-2 border-white shadow-[0_0_3px_rgba(0,0,0,0.8)] ${
            small ? 'h-3 w-3' : 'h-4 w-4'
          } ${active ? 'bg-[var(--focus-ring,#1A73E8)]' : 'bg-white/40'}`}
        />
      )}
    </button>
  )
}

type PartProps<T> = FrameProps & { part: T; change: (part: MaskPart, done: boolean) => void }

function LinearHandles({ part, change, ...frame }: PartProps<LinearMask>) {
  const { scale } = frame.map
  const { from, to } = part
  const middle: Position = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
  // Lines of equal strength, at right angles to the direction.
  const along = [(to[0] - from[0]) * scale[0], (to[1] - from[1]) * scale[1]]
  const length = Math.hypot(...along) || 1
  const across: Position = [-along[1] / length / scale[0], along[0] / length / scale[1]]
  const line = ([u, v]: Position) => {
    const at = (distance: number) =>
      screenOf(frame, [u + across[0] * distance, v + across[1] * distance])
    const [[x1, y1], [x2, y2]] = [at(-0.6), at(0.6)]
    return { x1, y1, x2, y2 }
  }
  return (
    <>
      <Lines width={frame.width} height={frame.height}>
        <line {...line(from)} />
        <line {...line(middle)} strokeDasharray="5 5" opacity={0.7} />
        <line {...line(to)} opacity={0.6} />
      </Lines>
      <Handle
        at={middle}
        frame={frame}
        label={t('Move the gradient')}
        first="linear"
        active={false}
        onMove={([u, v], done) => {
          const [du, dv] = [u - middle[0], v - middle[1]]
          change(
            { ...part, from: [from[0] + du, from[1] + dv], to: [to[0] + du, to[1] + dv] },
            done
          )
        }}
      />
      <Handle
        at={from}
        frame={frame}
        label={t('Full strength up to here')}
        onMove={(place, done) => change({ ...part, from: place }, done)}
      />
      <Handle
        at={to}
        frame={frame}
        label={t('No effect from here on')}
        onMove={(place, done) => change({ ...part, to: place }, done)}
      />
    </>
  )
}

function RadialHandles({ part, change, ...frame }: PartProps<RadialMask>) {
  const { scale } = frame.map
  const { center, radius, angle } = part
  const turn = (angle * Math.PI) / 180
  const onEdge = (at: number, factor = 1): Position => {
    const [x, y] = [Math.cos(at) * radius[0] * factor, Math.sin(at) * radius[1] * factor]
    return [
      center[0] + (x * Math.cos(turn) - y * Math.sin(turn)) / scale[0],
      center[1] + (x * Math.sin(turn) + y * Math.cos(turn)) / scale[1],
    ]
  }
  const outline = (factor: number) =>
    Array.from({ length: 73 }, (_, index) =>
      screenOf(frame, onEdge((index / 36) * Math.PI, factor)).join(' ')
    ).join('L')
  /** The second radius keeps its direction, the first one turns the ellipse. */
  const resize = (axis: 0 | 1, sign: 1 | -1) => (place: Position, done: boolean) => {
    const [dx, dy] = [(place[0] - center[0]) * scale[0], (place[1] - center[1]) * scale[1]]
    const next: [number, number] = [...radius]
    if (axis === 0) {
      next[0] = Math.max(0.005, Math.hypot(dx, dy))
      const degrees = (Math.atan2(sign * dy, sign * dx) * 180) / Math.PI
      change({ ...part, radius: next, angle: Number(degrees.toFixed(1)) }, done)
    } else {
      next[1] = Math.max(0.005, Math.abs(-dx * Math.sin(turn) + dy * Math.cos(turn)))
      change({ ...part, radius: next }, done)
    }
  }
  return (
    <>
      <Lines width={frame.width} height={frame.height}>
        <path d={`M${outline(1)}`} />
        {part.feather > 0.02 && part.feather < 0.98 ? (
          <path d={`M${outline(1 - part.feather)}`} strokeDasharray="5 5" opacity={0.7} />
        ) : null}
      </Lines>
      <Handle
        at={center}
        frame={frame}
        label={t('Move the ellipse')}
        first="radial"
        active={false}
        onMove={(place, done) => change({ ...part, center: place }, done)}
      />
      <Handle at={onEdge(0)} frame={frame} label={t('Width and angle')} onMove={resize(0, 1)} />
      <Handle
        at={onEdge(Math.PI)}
        frame={frame}
        label={t('Width and angle')}
        onMove={resize(0, -1)}
      />
      <Handle at={onEdge(Math.PI / 2)} frame={frame} label={t('Height')} onMove={resize(1, 1)} />
      <Handle at={onEdge(-Math.PI / 2)} frame={frame} label={t('Height')} onMove={resize(1, 1)} />
    </>
  )
}

/** Paints a mask, or what is to be repaired. A second finger zooms instead. */
function BrushArea({ width, height, map, local, viewer }: OverlayProps) {
  const { tool, brush } = local
  const cursorRef = useRef<HTMLDivElement>(null)
  const strokeRef = useRef<{ id: number; stroke: Stroke; remove: boolean } | null>(null)
  const [painted, setPainted] = useState<Stroke | null>(null)
  const longEdge = map.longEdge(width)
  const masking = tool?.type === 'mask'
  const erase = masking && local.erase

  /** A repair covers its place, however lightly it is painted. */
  const penOf = (event: React.PointerEvent) => (masking ? penStrength(event) : null)
  const placeOf = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    return map.toPhoto((event.clientX - box.left) / width, (event.clientY - box.top) / height)
  }
  const moveCursor = (event: React.PointerEvent<HTMLElement>) => {
    const cursor = cursorRef.current
    if (!cursor) return
    const box = event.currentTarget.getBoundingClientRect()
    cursor.style.transform = `translate(${event.clientX - box.left}px, ${event.clientY - box.top}px) translate(-50%, -50%)`
    cursor.style.opacity = event.pointerType === 'touch' ? '0' : '1'
  }
  const show = (stroke: Stroke, remove: boolean) => {
    if (masking) local.paint(stroke, remove, false)
    else setPainted(stroke)
  }
  const stop = () => {
    strokeRef.current = null
    setPainted(null)
    if (masking) local.cancel()
  }

  return (
    <>
      <div
        data-testid="brush-area"
        className={`absolute inset-0 touch-none overflow-hidden ${local.limit ? 'cursor-not-allowed' : 'cursor-none'}`}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          if (strokeRef.current) {
            // Two fingers zoom.
            if (strokeRef.current.id !== event.pointerId) stop()
            return
          }
          // The first finger is on a mark.
          if (event.pointerType === 'touch' && !event.isPrimary) return
          // The photo says why.
          if (local.limit) return
          event.currentTarget.setPointerCapture(event.pointerId)
          moveCursor(event)
          const strength = brush.opacity * (penOf(event) ?? 1)
          const stroke = startStroke({ ...brush, opacity: strength }, false, placeOf(event))
          strokeRef.current = { id: event.pointerId, stroke, remove: erase }
          show(stroke, erase)
        }}
        onPointerMove={(event) => {
          moveCursor(event)
          const current = strokeRef.current
          if (current?.id !== event.pointerId) return
          const pressed = penOf(event)
          const next = extendStroke(
            pressed === null
              ? current.stroke
              : pressStroke(current.stroke, brush.opacity * pressed),
            placeOf(event),
            map
          )
          if (next === current.stroke) return
          current.stroke = next
          show(next, current.remove)
        }}
        onPointerUp={(event) => {
          const current = strokeRef.current
          if (current?.id !== event.pointerId) return
          strokeRef.current = null
          setPainted(null)
          if (masking) local.paint(current.stroke, current.remove)
          else if (tool?.type === 'remove') local.remove(current.stroke)
          else if (tool?.type === 'heal' || tool?.type === 'clone')
            local.addRepair(tool.type, current.stroke)
          else if (tool?.type === 'dust') local.addRepair('heal', current.stroke)
        }}
        onPointerCancel={(event) => {
          if (strokeRef.current?.id === event.pointerId) stop()
        }}
        onPointerLeave={() => {
          if (cursorRef.current) cursorRef.current.style.opacity = '0'
        }}
      >
        <div
          ref={cursorRef}
          className={`pointer-events-none absolute left-0 top-0 rounded-full border-[1.5px] border-white opacity-0 ${erase ? 'border-dashed' : ''}`}
          style={{
            width: 2 * brushRadius(brush.size) * longEdge,
            height: 2 * brushRadius(brush.size) * longEdge,
            filter: HALO,
          }}
        />
      </div>
      <BrushPreview
        {...{ brush, viewer }}
        frame={{ width, height }}
        diameter={2 * brushRadius(brush.size) * longEdge}
      />
      {painted ? (
        <svg
          width={width}
          height={height}
          className="pointer-events-none absolute inset-0 overflow-visible"
          aria-hidden="true"
        >
          <path
            d={strokePath(painted.points, map, width, height)}
            fill="none"
            stroke="white"
            strokeOpacity={0.55}
            strokeWidth={2 * painted.radius * longEdge}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
    </>
  )
}

/** Draws a gradient or a circle with one movement. A tap puts one of the usual size there. */
function PlaceArea({
  width,
  height,
  map,
  local,
  shape,
  feather,
}: OverlayProps & Extract<PhotoTool, { type: 'place' }>) {
  const areaRef = useRef<HTMLButtonElement>(null)
  useToolFocus(areaRef, shape)
  /** Of the usual size, in the middle of the photo. */
  const first = (): MaskPart => {
    const part = createMaskPart(shape)
    return part.type === 'radial' && feather !== undefined ? { ...part, feather } : part
  }
  const startRef = useRef<{ id: number; from: Position } | null>(null)
  const placeOf = (event: React.PointerEvent<HTMLElement>): Position => {
    const box = event.currentTarget.getBoundingClientRect()
    return map.toPhoto((event.clientX - box.left) / width, (event.clientY - box.top) / height)
  }
  const partTo = (from: Position, to: Position): MaskPart => {
    const usual = first()
    const [dx, dy] = [(to[0] - from[0]) * map.scale[0], (to[1] - from[1]) * map.scale[1]]
    const length = Math.hypot(dx, dy)
    if (usual.type === 'radial')
      return { ...usual, center: from, radius: length < 0.02 ? usual.radius : [length, length] }
    if (usual.type !== 'linear') return usual
    return { ...usual, from, to: length < 0.02 ? [from[0], from[1] + 0.3] : to }
  }
  const stop = () => {
    startRef.current = null
    local.cancel()
  }
  return (
    <button
      ref={areaRef}
      type="button"
      data-testid="place-area"
      aria-label={
        shape === 'linear' ? t('Put the gradient on the photo') : t('Put the circle on the photo')
      }
      className="absolute inset-0 cursor-crosshair touch-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return
        event.preventDefault()
        event.stopPropagation()
        local.placePart(first(), true)
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        // Two fingers zoom.
        if (startRef.current) return stop()
        if (event.pointerType === 'touch' && !event.isPrimary) return
        event.currentTarget.setPointerCapture?.(event.pointerId)
        startRef.current = { id: event.pointerId, from: placeOf(event) }
      }}
      onPointerMove={(event) => {
        const start = startRef.current
        if (start?.id === event.pointerId)
          local.placePart(partTo(start.from, placeOf(event)), false)
      }}
      onPointerUp={(event) => {
        const start = startRef.current
        if (start?.id !== event.pointerId) return
        startRef.current = null
        local.placePart(partTo(start.from, placeOf(event)), true)
      }}
      onPointerCancel={(event) => {
        if (startRef.current?.id === event.pointerId) stop()
      }}
    />
  )
}

/**
 * The brush in the middle of what is seen, as long as its size or its edge changes. A finger has
 * no cursor that would show it.
 */
function BrushPreview({
  brush,
  viewer,
  frame,
  diameter,
}: {
  brush: BrushSettings
  viewer: Box
  frame: { width: number; height: number }
  diameter: number
}) {
  const [seen, setSeen] = useState({ size: brush.size, softness: brush.softness })
  const [shown, setShown] = useState(false)
  if (seen.size !== brush.size || seen.softness !== brush.softness) {
    setSeen({ size: brush.size, softness: brush.softness })
    setShown(true)
  }
  useEffect(() => {
    if (!shown) return
    const timer = setTimeout(() => setShown(false), PREVIEW_MS)
    return () => clearTimeout(timer)
  }, [shown, seen])
  const area = shared({ left: 0, top: 0, right: frame.width, bottom: frame.height }, viewer)
  if (!shown || !area) return null
  const circle = (width: number, className = '') => (
    <span
      className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white ${className}`}
      style={{ width, height: width, filter: HALO }}
    />
  )
  return (
    <div
      aria-hidden="true"
      data-testid="brush-preview"
      className="pointer-events-none absolute"
      style={{ left: (area.left + area.right) / 2, top: (area.top + area.bottom) / 2 }}
    >
      {circle(diameter)}
      {/* Up to here it has its full strength. */}
      {brush.softness > 0.02 && brush.softness < 0.98
        ? circle(diameter * (1 - brush.softness), 'border-dashed opacity-70')
        : null}
    </div>
  )
}

/** Where the photo was repaired, and where the chosen repair comes from. */
function RepairMarks({ width, height, map, state, local }: OverlayProps) {
  const frame = { width, height, map }
  const chosen = local.step === null ? null : state.retouch[local.step]
  const longEdge = map.longEdge(width)
  const outline = (step: RetouchStep, by: Position, name: string) => {
    if (step.type === 'patch') {
      const [x, y, w, h] = step.rect
      const corners: Position[] = [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ]
      return <path d={`M${corners.map((at) => screenOf(frame, at).join(' ')).join('L')}Z`} />
    }
    return step.strokes.map((stroke, index) => {
      const points = stroke.points.map((value, at) => value + by[at % 2])
      const thick = 2 * stroke.radius * longEdge
      if (points.length === 2) {
        const [cx, cy] = screenOf(frame, [points[0], points[1]])
        return <circle key={index} cx={cx} cy={cy} r={thick / 2 + 0.75} />
      }
      const path = strokePath(points, map, width, height)
      const id = `repair-${name}-${index}`
      return (
        // Only the edge of the stroke is drawn: the inside is cut out of a thicker one.
        <React.Fragment key={index}>
          <mask
            id={id}
            maskUnits="userSpaceOnUse"
            x={-width}
            y={-height}
            width={3 * width}
            height={3 * height}
          >
            <rect
              x={-width}
              y={-height}
              width={3 * width}
              height={3 * height}
              fill="white"
              stroke="none"
            />
            <path
              d={path}
              stroke="black"
              strokeWidth={thick}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </mask>
          <path
            d={path}
            mask={`url(#${id})`}
            strokeWidth={thick + 3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </React.Fragment>
      )
    })
  }
  const markSize = (step: RetouchStep) =>
    isDust(step) ? Math.max(18, 2 * step.strokes[0].radius * longEdge + 6) : 18
  const source: Position | null =
    chosen && chosen.type !== 'patch'
      ? [middleOf(chosen)[0] + chosen.offset[0], middleOf(chosen)[1] + chosen.offset[1]]
      : null
  const [from, to] = [source, chosen && middleOf(chosen)].map((at) => at && screenOf(frame, at))
  return (
    <>
      {state.retouch.some(isDust) ? (
        <Lines width={width} height={height}>
          {state.retouch.map((step, index) =>
            isDust(step) && index !== local.step ? (
              <React.Fragment key={index}>{outline(step, [0, 0], `dust-${index}`)}</React.Fragment>
            ) : null
          )}
        </Lines>
      ) : null}
      {chosen ? (
        <Lines width={width} height={height}>
          {outline(chosen, [0, 0], 'place')}
          {chosen.type !== 'patch' ? outline(chosen, chosen.offset, 'source') : null}
          {from && to ? (
            <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} strokeDasharray="4 4" />
          ) : null}
        </Lines>
      ) : null}
      {state.retouch.map((step, index) => (
        <Handle
          key={index}
          at={middleOf(step)}
          frame={frame}
          label={
            isDust(step)
              ? t('Dust {value}', { value: index + 1 })
              : t('Repair {value}', { value: index + 1 })
          }
          small
          // Not larger than what is seen, so that dust right beside it can be painted over.
          size={local.tool?.type === 'dust' ? markSize(step) : undefined}
          bare={isDust(step)}
          active={index === local.step}
          onPress={() => local.selectStep(index)}
        />
      ))}
      {source && chosen && chosen.type !== 'patch' && local.step !== null ? (
        <Handle
          at={source}
          frame={frame}
          label={t('Move the source')}
          active={false}
          onMove={([u, v], done) => {
            const [x, y] = middleOf(chosen)
            local.changeStep(local.step!, { ...chosen, offset: [u - x, v - y] }, done)
          }}
        />
      ) : null}
    </>
  )
}
