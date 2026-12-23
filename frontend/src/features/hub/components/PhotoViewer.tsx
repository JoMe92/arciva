import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { withBase } from '../../../shared/api/base'
import TurnIcon from '../../../components/TurnIcon'
import TrashIcon from '../../../shared/icons/TrashIcon'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FolderIcon,
  FolderPlusIcon,
} from '../../workspace/components/icons'
import type { HubTile } from '../types'
import { photoDateLabel } from '../utils'

const SWIPE_DISTANCE = 48

type PhotoViewerProps = {
  tiles: HubTile[]
  index: number
  /** Photos in the source, including those that are not loaded yet. */
  total: number
  onIndexChange: (index: number) => void
  onAdd: () => void
  onTurn: (quarters: 1 | 3) => void
  onChangeDate: () => void
  onDelete: () => void
  onClose: () => void
}

/** Shows one photo of the library on the whole screen and links to its projects. */
export default function PhotoViewer({
  tiles,
  index,
  total,
  onIndexChange,
  onAdd,
  onTurn,
  onChangeDate,
  onDelete,
  onClose,
}: PhotoViewerProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const photo = tiles[index].primary
  const hasPrevious = index > 0
  const hasNext = index < tiles.length - 1

  const step = (delta: number) => {
    if (delta < 0 ? hasPrevious : hasNext) onIndexChange(index + delta)
  }

  // Focus moves into the viewer and back to the tile afterwards.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => previous?.focus({ preventScroll: true })
  }, [])

  // The neighbours are loaded ahead, so stepping shows them at once.
  useEffect(() => {
    for (const neighbour of [tiles[index + 1], tiles[index - 1]]) {
      const url = withBase(neighbour?.primary.preview_url)
      if (url) new Image().src = url
    }
  }, [tiles, index])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') onClose()
    else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === 'ArrowRight') step(1)
    else if (event.key.toLowerCase() === 'r' && !event.ctrlKey && !event.metaKey && !event.altKey)
      onTurn(event.shiftKey ? 3 : 1)
    else if (event.key === 'Delete') onDelete()
    else if (event.key === 'Tab') {
      const targets = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>('a, button:not(:disabled)') ?? []
      )
      const position = targets.indexOf(document.activeElement as HTMLElement)
      const next = position + (event.shiftKey ? -1 : 1)
      targets[(next + targets.length) % targets.length]?.focus()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  const handleTouchEnd = (event: React.TouchEvent) => {
    const start = touchStart.current
    touchStart.current = null
    // A zoomed page is panned, not swiped.
    if (!start || (window.visualViewport?.scale ?? 1) > 1.01) return
    const { clientX, clientY } = event.changedTouches[0]
    const dx = clientX - start.x
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < 2 * Math.abs(clientY - start.y)) return
    step(dx > 0 ? -1 : 1)
  }

  const placeholder = withBase(photo.grid_url ?? photo.thumb_url)
  const preview = withBase(photo.preview_url)
  const stepButton =
    'absolute top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 disabled:opacity-30 sm:flex'

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={photo.original_filename}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="safe-top safe-bottom safe-x fixed inset-0 z-[70] flex flex-col bg-[#161513] text-white outline-none"
    >
      <div className="flex h-14 flex-shrink-0 items-center gap-2 px-2">
        <button
          type="button"
          onClick={onClose}
          aria-label="Back to the library"
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/10"
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onChangeDate}
          title="Change capture date"
          className="h-11 min-w-0 flex-1 rounded-lg text-left hover:bg-white/10"
        >
          <h2 className="truncate text-sm font-semibold">{photo.original_filename}</h2>
          <p className="truncate text-xs text-white/70">
            <span className="underline decoration-dotted underline-offset-2">
              {photoDateLabel(photo)}
            </span>
            {photo.width && photo.height ? ` · ${photo.width} × ${photo.height}` : ''}
          </p>
        </button>
        <span className="flex-shrink-0 px-2 text-xs tabular-nums text-white/70">
          {index + 1} / {total}
        </span>
        <button
          type="button"
          onClick={() => onTurn(3)}
          aria-label="Turn left"
          title="Turn left (Shift + R)"
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/10"
        >
          <TurnIcon left className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => onTurn(1)}
          aria-label="Turn right"
          title="Turn right (R)"
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/10"
        >
          <TurnIcon className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          aria-label="Move to trash"
          title="Move to trash (Delete)"
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/10"
        >
          <TrashIcon className="h-5 w-5" />
        </button>
      </div>

      <div
        className="relative min-h-0 flex-1"
        onTouchStart={(event) => {
          const touch = event.touches[0]
          touchStart.current =
            event.touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null
        }}
        onTouchEnd={handleTouchEnd}
      >
        {placeholder ? (
          <img
            key={`small-${photo.asset_id}`}
            src={placeholder}
            alt=""
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : null}
        {preview ? (
          <img
            key={photo.asset_id}
            src={preview}
            alt={photo.original_filename}
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          <p className="absolute inset-x-0 bottom-4 text-center text-sm text-white/70">
            The preview is not ready yet.
          </p>
        )}
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={!hasPrevious}
          aria-label="Previous photo"
          className={`${stepButton} left-3`}
        >
          <ChevronLeftIcon className="h-6 w-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={!hasNext}
          aria-label="Next photo"
          className={`${stepButton} right-3`}
        >
          <ChevronRightIcon className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      <div className="flex flex-shrink-0 items-center gap-2 overflow-x-auto p-3">
        <button
          type="button"
          onClick={onAdd}
          className="flex h-11 flex-shrink-0 items-center gap-2 rounded-full border border-white/40 px-4 text-sm font-medium hover:bg-white/10"
        >
          <FolderPlusIcon className="h-4 w-4" aria-hidden="true" />
          Add to project
        </button>
        {photo.projects?.map((project) => (
          <Link
            key={project.project_id}
            to={`/projects/${project.project_id}`}
            className="flex h-11 max-w-full flex-shrink-0 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-medium hover:bg-white/20"
          >
            <FolderIcon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{project.title}</span>
          </Link>
        ))}
      </div>
    </div>,
    document.body
  )
}
