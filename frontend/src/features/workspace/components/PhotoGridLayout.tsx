import React, { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { useVisibleRange } from '../../../shared/hooks/useVisibleRange'
import { computeCols } from '../utils'

/**
 * A grid that only creates the tiles on the screen and close to it. All rows must have
 * the same height, and the parent element must be the one that scrolls.
 */
export function PhotoGridLayout<Item>({
  items,
  minTileWidth,
  gap,
  padding,
  /** Height of a row without its image, until the first one has been measured. */
  captionHeight = 0,
  children,
}: {
  items: Item[]
  minTileWidth: number
  gap: number
  padding: number
  captionHeight?: number
  children: (item: Item, index: number) => React.ReactNode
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
  const columns = computeCols(inner, minTileWidth, gap)
  const tile = (inner - gap * (columns - 1)) / columns
  // The caption can change with the number of columns.
  const stride = tile + (measured.tile === minTileWidth ? measured.caption : captionHeight) + gap
  const rows = Math.ceil(items.length / columns)
  const { start, end } = useVisibleRange(grid?.parentElement ?? null, {
    count: rows,
    stride,
    offset: padding,
  })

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
      {items
        .slice(start * columns, end * columns)
        .map((item, index) => children(item, start * columns + index))}
    </div>
  )
}
