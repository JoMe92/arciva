import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { HubViewMode, VirtualMetrics } from '../types'
import { PassingContext, useFastScroll } from '../../../shared/hooks/useFastScroll'
import { useKeepPlace } from '../../../shared/hooks/useKeepPlace'
import { usePinchColumns } from '../../../shared/hooks/usePinchColumns'
import { useVisibleRange } from '../../../shared/hooks/useVisibleRange'
import { cellIndex, nextIndex, useGridFocus } from '../../../shared/hooks/useGridFocus'
import type { DateName } from '../../../shared/dateScale'
import { newPlace, type GridPlace } from '../../../shared/gridPlace'
import { MIN_COLUMNS } from '../../../shared/thumbSize'
import { GridCell, type RenderCell } from '../../../shared/components/GridCell'
import ScrollTimeline from './ScrollTimeline'

type VirtualizedGridProps<T> = {
  items: T[]
  viewMode: HubViewMode
  /** Row height, or a function of the column width. */
  rowHeight: number | ((columnWidth: number) => number)
  columnWidth: number
  gap: number
  /** Thumbnails of the shared size, which two fingers change. */
  pinch?: boolean
  /** Kept by the owner, to return to the same photos later. */
  place?: React.RefObject<GridPlace>
  /** Another list starts at the top. */
  listKey?: string
  /** The item that is open over the grid, or -1. */
  openIndex?: number
  itemKey: (item: T) => React.Key
  renderItem: RenderCell<T>
  onScrollMetrics?: (metrics: VirtualMetrics) => void
  /**
   * Selects an item with the keyboard: Space the one with the focus, Shift with an arrow key
   * all from `from` to it.
   */
  onKeySelect?: (item: T, from?: T) => void
  /** Name of the date of an item, for lists sorted by date. Long lists then get a handle. */
  dateLabel?: (item: T) => DateName
}

const PADDING = 2

export default function VirtualizedAssetGrid<T>({
  items,
  viewMode,
  rowHeight: rowHeightOption,
  columnWidth,
  gap,
  pinch = false,
  place,
  listKey = '',
  openIndex,
  itemKey,
  renderItem,
  onScrollMetrics,
  onKeySelect,
  dateLabel,
}: VirtualizedGridProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const setScrollRef = useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node
    setScroller(node)
  }, [])
  const passing = useFastScroll(scroller)
  const [viewportWidth, setViewportWidth] = useState(0)

  useEffect(() => {
    const node = scrollRef.current
    if (!node || !onScrollMetrics) return
    const handleScroll = () =>
      onScrollMetrics({
        scrollTop: node.scrollTop,
        scrollHeight: node.scrollHeight,
        clientHeight: node.clientHeight,
      })
    node.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()
    return () => node.removeEventListener('scroll', handleScroll)
  }, [onScrollMetrics])

  // Before the photos ask for their files, as the width decides about the size.
  useLayoutEffect(() => {
    if (!scroller) return
    const update = () => setViewportWidth(scroller.clientWidth)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(scroller)
    return () => observer.disconnect()
  }, [scroller])

  const columns = useMemo(() => {
    if (viewMode === 'list') return 1
    if (!viewportWidth) return 1
    const rawColumns = Math.floor((viewportWidth - 2 * PADDING + gap) / (columnWidth + gap))
    return Math.max(pinch ? MIN_COLUMNS : 1, rawColumns)
  }, [viewMode, viewportWidth, columnWidth, gap, pinch])

  const actualColumnWidth = (viewportWidth - 2 * PADDING - gap * (columns - 1)) / columns
  const rowHeight =
    typeof rowHeightOption === 'number'
      ? rowHeightOption
      : Math.round(rowHeightOption(actualColumnWidth))
  const rowStride = rowHeight + gap
  const ownPlace = useRef(newPlace())
  const layout = { columns, stride: rowStride, offset: 0, place: place ?? ownPlace }
  useKeepPlace(scroller, {
    ...layout,
    listKey,
    open: openIndex,
    ready: viewportWidth > 0,
  })
  usePinchColumns(scroller, {
    ...layout,
    enabled: pinch && viewMode === 'grid',
    width: viewportWidth - 2 * PADDING,
    gap,
  })
  const totalRows = Math.max(1, Math.ceil(items.length / columns))
  const { start, end } = useVisibleRange(scroller, { count: totalRows, stride: rowStride })
  const visible = items.slice(start * columns, end * columns)
  const focusItem = useGridFocus(scroller, { count: items.length, columns, stride: rowStride })
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const from = cellIndex(event.target)
    if (from < 0) return
    if (event.key === ' ' && onKeySelect && !event.repeat) {
      event.preventDefault()
      onKeySelect(items[from])
      return
    }
    const to = nextIndex(event.key, from, { count: items.length, columns })
    if (to === null) return
    event.preventDefault()
    if (to === from) return
    if (event.shiftKey) onKeySelect?.(items[to], items[from])
    focusItem(to)
  }
  const labelAt = (scrollTop: number) => {
    const row = Math.max(0, Math.floor(scrollTop / rowStride))
    const item = items[Math.min(items.length - 1, row * columns)]
    return item && dateLabel ? dateLabel(item) : null
  }

  return (
    <div className="relative h-full">
      <div
        ref={setScrollRef}
        onKeyDown={handleKeyDown}
        // Some browsers click a button when the key comes up again.
        onKeyUp={(event) => {
          if (event.key === ' ' && onKeySelect && cellIndex(event.target) >= 0)
            event.preventDefault()
        }}
        className={`h-full overflow-y-auto overscroll-contain [overflow-anchor:none] ${pinch ? 'touch-pan-y' : ''}`}
      >
        <div
          style={{
            paddingTop: start * rowStride,
            paddingBottom: Math.max(0, (totalRows - end) * rowStride),
            paddingLeft: PADDING,
            paddingRight: PADDING,
          }}
        >
          <div
            className="grid"
            style={{
              gap,
              gridAutoRows: rowHeight,
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
            }}
          >
            <PassingContext value={passing}>
              {visible.map((item, index) => (
                <div
                  key={itemKey(item)}
                  data-grid-index={start * columns + index}
                  className="min-w-0"
                >
                  <GridCell
                    item={item}
                    index={start * columns + index}
                    width={actualColumnWidth}
                    render={renderItem}
                  />
                </div>
              ))}
            </PassingContext>
          </div>
        </div>
      </div>
      {dateLabel && scroller ? <ScrollTimeline scroller={scroller} labelAt={labelAt} /> : null}
    </div>
  )
}
