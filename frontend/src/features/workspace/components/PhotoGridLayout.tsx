import React, { useCallback, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import ScrollTimeline from '../../hub/components/ScrollTimeline'
import { GridCell, type RenderCell } from '../../../shared/components/GridCell'
import type { DateName } from '../../../shared/dateScale'
import { PassingContext, useFastScroll } from '../../../shared/hooks/useFastScroll'
import { newPlace, type GridPlace } from '../../../shared/gridPlace'
import { useKeepPlace } from '../../../shared/hooks/useKeepPlace'
import { usePinchColumns } from '../../../shared/hooks/usePinchColumns'
import { useVisibleRange } from '../../../shared/hooks/useVisibleRange'
import { computeCols } from '../utils'

/** For moving through the grid with the keyboard. */
export type GridHandle = {
  columns: number
  /** Scrolls only as far as needed, and gives the photo the focus. */
  show: (index: number) => void
}

/**
 * A grid that only creates the tiles on the screen and close to it. All rows must have
 * the same height, and the parent element must be the one that scrolls. The handle for
 * dates goes into the element around it, which must have a position.
 */
export function PhotoGridLayout<Item>({
  items,
  minTileWidth,
  gap,
  padding,
  /** Height of a row without its image, until the first one has been measured. */
  captionHeight = 0,
  /** Name of the date of an item, for lists sorted by date. Long lists then get a handle. */
  dateLabel,
  minColumns = 1,
  pinch = false,
  place,
  listKey = '',
  handle,
  itemKey,
  children,
}: {
  items: Item[]
  minTileWidth: number
  gap: number
  padding: number
  captionHeight?: number
  dateLabel?: (item: Item) => DateName
  minColumns?: number
  /** Two fingers change the size of the thumbnails on compact screens. */
  pinch?: boolean
  /** Kept by the owner, to return to the same photos later. */
  place?: React.RefObject<GridPlace>
  /** Another list starts at the top. */
  listKey?: string
  handle?: React.RefObject<GridHandle | null>
  itemKey: (item: Item) => React.Key
  children: RenderCell<Item>
}) {
  const [grid, setGrid] = useState<HTMLDivElement | null>(null)
  const [width, setWidth] = useState(0)
  const [measured, setMeasured] = useState({ tile: 0, caption: captionHeight })
  const tilesRef = useRef<HTMLDivElement | null>(null)
  const setGridRef = useCallback((node: HTMLDivElement | null) => {
    tilesRef.current = node
    setGrid(node)
  }, [])

  useLayoutEffect(() => {
    if (!grid) return
    // Not rounded: over thousands of rows, fractions add up.
    const update = () => setWidth(grid.getBoundingClientRect().width)
    update()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(update)
    observer.observe(grid)
    return () => observer.disconnect()
  }, [grid])

  const inner = (width || window.innerWidth) - 2 * padding
  const columns = Math.max(minColumns, computeCols(inner, minTileWidth, gap))
  const tile = (inner - gap * (columns - 1)) / columns
  // The caption can change with the number of columns.
  const stride = tile + (measured.tile === minTileWidth ? measured.caption : captionHeight) + gap
  const rows = Math.ceil(items.length / columns)
  const scroller = grid?.parentElement ?? null
  const ownPlace = useRef(newPlace())
  const layout = { columns, stride, offset: padding, place: place ?? ownPlace }
  // Before the visible rows are chosen, which depend on the position.
  useKeepPlace(scroller, { ...layout, listKey, ready: width > 0 })
  usePinchColumns(scroller, { ...layout, enabled: pinch, width: inner, gap })
  const { start, end } = useVisibleRange(scroller, {
    count: rows,
    stride,
    offset: padding,
  })

  // The tile may only be created once the grid has scrolled to it.
  const focusRef = useRef<number | null>(null)
  const focusTile = useCallback(() => {
    const tile = tilesRef.current?.querySelector<HTMLElement>(
      `[data-grid-index="${focusRef.current}"]`
    )
    if (!tile) return
    focusRef.current = null
    tile.focus({ preventScroll: true })
  }, [])
  useLayoutEffect(() => {
    if (focusRef.current !== null) focusTile()
  })
  useImperativeHandle(handle, () => {
    const show = (index: number) => {
      if (scroller) {
        const top = padding + Math.floor(index / columns) * stride
        const height = scroller.clientHeight
        if (top - gap < scroller.scrollTop) scroller.scrollTop = Math.max(0, top - padding)
        else if (top + stride > scroller.scrollTop + height)
          scroller.scrollTop = top + stride - height
      }
      focusRef.current = index
      focusTile()
    }
    return { columns, show }
  }, [columns, focusTile, gap, padding, scroller, stride])

  const passing = useFastScroll(scroller)
  const labelAt = (scrollTop: number) => {
    const row = Math.max(0, Math.floor((scrollTop - padding) / stride))
    const item = items[Math.min(items.length - 1, row * columns)]
    return item && dateLabel ? dateLabel(item) : null
  }

  useLayoutEffect(() => {
    const first = tilesRef.current?.firstElementChild
    if (!width || !first) return
    const height = first.getBoundingClientRect().height
    if (!height) return
    const caption = Math.max(0, height - tile)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the height is only known after layout
    setMeasured((prev) =>
      prev.tile === minTileWidth && Math.abs(prev.caption - caption) < 0.01
        ? prev
        : { tile: minTileWidth, caption }
    )
  }, [columns, minTileWidth, tile, width])

  return (
    <div
      ref={setGridRef}
      className="grid content-start"
      style={{
        gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
        gap,
        padding,
        paddingTop: padding + start * stride,
        minHeight: rows * stride - gap + 2 * padding,
      }}
    >
      <PassingContext value={passing}>
        {items.slice(start * columns, end * columns).map((item, index) => (
          <GridCell
            key={itemKey(item)}
            item={item}
            index={start * columns + index}
            width={tile}
            render={children}
          />
        ))}
      </PassingContext>
      {dateLabel && scroller?.parentElement
        ? createPortal(
            <ScrollTimeline scroller={scroller} labelAt={labelAt} />,
            scroller.parentElement
          )
        : null}
    </div>
  )
}
