import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { HubViewMode, VirtualMetrics } from '../types'
import TimelineHandle from './TimelineHandle'

type VirtualizedGridProps<T> = {
  items: T[]
  viewMode: HubViewMode
  /** Row height, or a function of the column width. */
  rowHeight: number | ((columnWidth: number) => number)
  columnWidth: number
  gap: number
  /** `passing` is true while the list moves too fast to look at photos. */
  renderItem: (item: T, passing: boolean) => React.ReactNode
  onScrollMetrics?: (metrics: VirtualMetrics) => void
  /** Date of an item, for lists sorted by date. Long lists then get a handle. */
  dateLabel?: (item: T) => string
}

const PADDING = 2
/** Shorter lists are easy to scroll without a handle. */
const MIN_SCREENS_FOR_HANDLE = 3
/** Moving more than this in one step is not looking at photos any more. */
const PASSING_SCREENS = 0.75
const SETTLED_MS = 120

export default function VirtualizedAssetGrid<T>({
  items,
  viewMode,
  rowHeight: rowHeightOption,
  columnWidth,
  gap,
  renderItem,
  onScrollMetrics,
  dateLabel,
}: VirtualizedGridProps<T>) {
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [passing, setPassing] = useState(false)
  const [viewportHeight, setViewportHeight] = useState(0)
  const [viewportWidth, setViewportWidth] = useState(0)

  useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    let previous = node.scrollTop
    let timer: ReturnType<typeof setTimeout> | undefined
    const handleScroll = () => {
      setScrollTop(node.scrollTop)
      const passed = Math.abs(node.scrollTop - previous) > PASSING_SCREENS * node.clientHeight
      previous = node.scrollTop
      if (passed || timer) {
        // Loading hundreds of photos on the way would delay those at the destination.
        clearTimeout(timer)
        timer = setTimeout(() => {
          timer = undefined
          setPassing(false)
        }, SETTLED_MS)
        setPassing(true)
      }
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
    return () => {
      clearTimeout(timer)
      // The next listener would not know that photos are still hidden.
      if (timer) setPassing(false)
      node.removeEventListener('scroll', handleScroll)
    }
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
    return Math.max(1, rawColumns)
  }, [viewMode, viewportWidth, columnWidth, gap])

  const actualColumnWidth = (viewportWidth - 2 * PADDING - gap * (columns - 1)) / columns
  const rowHeight =
    typeof rowHeightOption === 'number'
      ? rowHeightOption
      : Math.round(rowHeightOption(actualColumnWidth))
  const rowStride = rowHeight + gap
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
      <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain">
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
            {visible.map((item) => renderItem(item, passing))}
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
