import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { HubViewMode, VirtualMetrics } from '../types'
import { useFastScroll } from '../../../shared/hooks/useFastScroll'
import { useKeepPlace } from '../../../shared/hooks/useKeepPlace'
import { usePinchColumns } from '../../../shared/hooks/usePinchColumns'
import { newPlace, type GridPlace } from '../../../shared/gridPlace'
import { MIN_COLUMNS } from '../../../shared/thumbSize'
import TimelineHandle from './TimelineHandle'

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
  /** `passing` is true while the list moves too fast to look at photos. */
  renderItem: (item: T, passing: boolean, tileWidth: number) => React.ReactNode
  onScrollMetrics?: (metrics: VirtualMetrics) => void
  /** Date of an item, for lists sorted by date. Long lists then get a handle. */
  dateLabel?: (item: T) => string
}

const PADDING = 2
/** Shorter lists are easy to scroll without a handle. */
const MIN_SCREENS_FOR_HANDLE = 3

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
  renderItem,
  onScrollMetrics,
  dateLabel,
}: VirtualizedGridProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null)
  const setScrollRef = useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node
    setScroller(node)
  }, [])
  const [scrollTop, setScrollTop] = useState(0)
  const passing = useFastScroll(scroller)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [viewportWidth, setViewportWidth] = useState(0)

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    const handleScroll = () => {
      setScrollTop(node.scrollTop)
      if (onScrollMetrics) {
        onScrollMetrics({
          scrollTop: node.scrollTop,
          scrollHeight: node.scrollHeight,
          clientHeight: node.clientHeight,
        })
      }
    }
    node.addEventListener('scroll', handleScroll)
    handleScroll()
    return () => node.removeEventListener('scroll', handleScroll)
  }, [onScrollMetrics])

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    const observer = new ResizeObserver((entries) => {
      if (!entries.length) return
      const rect = entries[0].contentRect
      setViewportHeight(rect.height)
      setViewportWidth(rect.width)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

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
    onMove: setScrollTop,
  })
  usePinchColumns(scroller, {
    ...layout,
    enabled: pinch && viewMode === 'grid',
    width: viewportWidth - 2 * PADDING,
    gap,
  })
  const overscan = 3
  const totalRows = Math.max(1, Math.ceil(items.length / columns))
  const startRow = Math.max(0, Math.floor(scrollTop / rowStride) - overscan)
  const endRow = Math.min(
    totalRows,
    Math.ceil((scrollTop + (viewportHeight || rowStride)) / rowStride) + overscan
  )
  const startIndex = Math.min(items.length, startRow * columns)
  const endIndex = Math.min(items.length, endRow * columns)
  const visible = items.slice(startIndex, endIndex)
  const paddingTop = startRow * rowStride
  const paddingBottom = Math.max(0, (totalRows - endRow) * rowStride)

  const listHeight = totalRows * rowStride - gap
  const topItem = items[Math.min(items.length - 1, Math.floor(scrollTop / rowStride) * columns)]
  const showHandle = dateLabel && topItem && listHeight > MIN_SCREENS_FOR_HANDLE * viewportHeight

  return (
    <div className="relative h-full">
      <div
        ref={setScrollRef}
        className={`h-full overflow-y-auto overscroll-contain [overflow-anchor:none] ${pinch ? 'touch-pan-y' : ''}`}
      >
        <div
          style={{
            paddingTop,
            paddingBottom,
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
            {visible.map((item) => renderItem(item, passing, actualColumnWidth))}
          </div>
        </div>
      </div>
      {showHandle ? (
        <TimelineHandle
          scrollTop={scrollTop}
          scrollHeight={listHeight}
          clientHeight={viewportHeight}
          label={dateLabel(topItem)}
          onScrollTo={(top) => scrollRef.current?.scrollTo({ top })}
        />
      ) : null}
    </div>
  )
}
