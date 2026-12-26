import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { withBase } from '../../../shared/api/base'
import type { SimilarShot } from '../../../shared/api/similar'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage } from '../../agent/agentSize'
import { useAgentOpen, useTellAgent } from '../../agent/agentStore'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import TrashIcon from '../../../shared/icons/TrashIcon'
import { trapTab } from '../../../shared/trapTab'
import { CheckIcon, ChevronLeftIcon } from '../../workspace/components/icons'
import ZoomablePhoto, { WHOLE, type ZoomHandle } from './ZoomablePhoto'
import { t } from '../../../shared/i18n'

/** The shots of a scene one after the other, all magnified at the same place. */
export default function SimilarViewer({
  shots,
  index,
  bestId,
  leaving,
  onIndexChange,
  onToggle,
  onClose,
}: {
  shots: SimilarShot[]
  index: number
  bestId: string
  /** The photos that go to the trash. */
  leaving: Set<string>
  onIndexChange: (index: number) => void
  onToggle: (id: string) => void
  onClose: () => void
}) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomHandle>(null)
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const [view, setView] = useState(WHOLE)
  const photo = shots[index].asset
  const leaves = leaving.has(photo.asset_id)
  const asking = useAgentOpen()
  useTellAgent({ photo_id: photo.asset_id, label: photo.original_filename ?? undefined }, 'over')

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => previous?.focus({ preventScroll: true })
  }, [])

  // All of them are loaded, so that switching shows only what differs.
  useEffect(() => {
    for (const { asset } of shots) {
      const url = withBase(asset.preview_url)
      if (url) new Image().src = url
    }
  }, [shots])

  const neighbour = (shot?: SimilarShot) => {
    if (!shot) return null
    const { asset_id: id, preview_url, grid_url, thumb_url } = shot.asset
    const placeholder = withBase(grid_url ?? thumb_url)
    return { id, src: withBase(preview_url) ?? placeholder, placeholder }
  }
  const step = (delta: number) => {
    if (shots[index + delta]) onIndexChange(index + delta)
  }

  const handleKeyDown = (event: React.KeyboardEvent) => {
    event.stopPropagation()
    if (event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') onClose()
    else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === 'ArrowRight') step(1)
    else if (event.key === 'x' || event.key === 'Delete') onToggle(photo.asset_id)
    else if (event.key === '+' || event.key === '=') zoomRef.current?.zoomBy(1.5)
    else if (event.key === '-') zoomRef.current?.zoomBy(1 / 1.5)
    else if (event.key === '0') zoomRef.current?.zoomBy(0)
    else return trapTab(event, dialogRef.current)
    event.preventDefault()
  }

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal={!asking}
      aria-label={t('Similar photos')}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="beside-assistant safe-top safe-bottom safe-x fixed inset-0 z-[70] flex flex-col bg-[#161513] text-white outline-none"
    >
      <div className="flex h-14 flex-shrink-0 items-center gap-2 px-2 short:h-11">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Back to the groups')}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/10"
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{photo.original_filename}</p>
          <p className="text-xs text-white/70">
            {photo.asset_id === bestId
              ? t('{value} of {length} · Suggested', { value: index + 1, length: shots.length })
              : t('{value} of {length}', { value: index + 1, length: shots.length })}
          </p>
        </div>
        <AgentButton onPhoto compact={compact || narrow} />
        <button
          type="button"
          onClick={() => onToggle(photo.asset_id)}
          aria-pressed={leaves}
          aria-label={t('Trash')}
          title={t('Move to the trash (X)')}
          className={`flex h-11 flex-shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold ${
            leaves ? 'border-transparent bg-[#B42318]' : 'border-white/40 hover:bg-white/10'
          }`}
        >
          <TrashIcon className="h-4 w-4" />
          {leaves ? t('Marked') : t('Trash')}
        </button>
      </div>
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <ZoomablePhoto
          ref={zoomRef}
          assetId={photo.asset_id}
          name={photo.original_filename}
          placeholder={withBase(photo.grid_url ?? photo.thumb_url)}
          preview={withBase(photo.preview_url)}
          width={photo.width}
          height={photo.height}
          previous={neighbour(shots[index - 1])}
          next={neighbour(shots[index + 1])}
          onSwipe={step}
          view={view}
          onViewChange={setView}
          controls={!compact}
        />
      </div>
      <div
        role="group"
        aria-label={t('Shots')}
        className="viewer-actions flex flex-shrink-0 gap-2 overflow-x-auto p-2 short:p-1"
      >
        {shots.map(({ asset }, position) => (
          <button
            key={asset.asset_id}
            type="button"
            onClick={() => onIndexChange(position)}
            aria-current={position === index}
            aria-label={t('Show {original_filename}', {
              original_filename: asset.original_filename,
            })}
            className={`relative h-16 w-16 flex-shrink-0 overflow-hidden rounded-lg border-2 short:h-11 short:w-11 ${
              position === index ? 'border-white' : 'border-transparent'
            }`}
          >
            <img
              src={withBase(asset.thumb_url) ?? undefined}
              alt=""
              className={`h-full w-full object-cover ${leaving.has(asset.asset_id) ? 'opacity-35' : ''}`}
            />
            {leaving.has(asset.asset_id) ? (
              <TrashIcon className="absolute inset-0 m-auto h-5 w-5" />
            ) : asset.asset_id === bestId ? (
              <CheckIcon
                className="absolute bottom-0.5 right-0.5 h-4 w-4 rounded-full bg-[#1F7A50] p-0.5"
                aria-hidden="true"
              />
            ) : null}
          </button>
        ))}
      </div>
    </div>,
    document.body
  )
}
