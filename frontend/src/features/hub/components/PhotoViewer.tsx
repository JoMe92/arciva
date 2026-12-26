import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import ContextMenu from '../../../components/ContextMenu'
import type { MenuItem } from '../../../components/MenuEntries'
import { menuPlace, type MenuPlace } from '../../../components/menuPlace'
import { isDeleteKey } from '../../../shared/keyboard'
import { withBase } from '../../../shared/api/base'
import TurnIcon from '../../../components/TurnIcon'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage } from '../../agent/agentSize'
import { useAgentOpen } from '../../agent/agentStore'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import TrashIcon from '../../../shared/icons/TrashIcon'
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExportIcon,
  FolderIcon,
  FolderPlusIcon,
  InfoIcon,
} from '../../workspace/components/icons'
import VideoPlayer from '../../../shared/components/VideoPlayer'
import ZoomablePhoto, { type ZoomHandle } from './ZoomablePhoto'
import { useKnownTile } from '../lightPhotos'
import type { HubTile } from '../types'
import { photoDateLabel } from '../utils'
import { canDo } from '../../../shared/library'
import MissingPicture, { useBestPicture } from '../../phone/MissingPicture'
import { rawText } from '../../phone/rawText'
import { t } from '../../../shared/i18n'

const neighbour = (tile: HubTile | undefined) => {
  if (!tile) return null
  const { asset_id: id, preview_url, grid_url, thumb_url } = tile.primary
  const placeholder = withBase(grid_url ?? thumb_url)
  return { id, src: withBase(preview_url) ?? placeholder, placeholder }
}

type PhotoViewerProps = {
  tiles: HubTile[]
  index: number
  /** Photos in the source, including those that are not loaded yet. */
  total: number
  onIndexChange: (index: number) => void
  onAdd: () => void
  onTurn: (quarters: 1 | 3) => void
  onChangeDate: () => void
  onExport: () => void
  onShowDetails: () => void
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
  onExport,
  onShowDetails,
  onDelete,
  onClose,
}: PhotoViewerProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomHandle>(null)
  const { compact } = useCompactLayout()
  const narrow = useNarrowPage()
  const [photoOnlyWanted, setPhotoOnly] = useState(false)
  const navigate = useNavigate()
  const [menuAt, setMenuAt] = useState<MenuPlace | null>(null)
  const closeMenu = useCallback(() => setMenuAt(null), [])
  const asking = useAgentOpen()
  const { primary: photo } = useKnownTile(tiles[index])
  const previous = useKnownTile(tiles[index - 1] as HubTile | undefined)
  const next = useKnownTile(tiles[index + 1] as HubTile | undefined)
  const isVideo = photo.type === 'VIDEO'
  // Some things need the server, which does not have a photo of the phone yet.
  const canExport = canDo('server-export', photo)
  const canTrash = canDo('trash', photo)
  const canTurn = !isVideo && canDo('turn', photo)
  const canChange = canDo('details', photo)
  const pictureSizes = {
    thumb: withBase(photo.thumb_url),
    grid: withBase(photo.grid_url),
    preview: withBase(photo.preview_url),
    placeholder: photo.placeholder,
  }
  const preview = useBestPicture(pictureSizes) ?? null
  const placeholder =
    preview === pictureSizes.preview ? (pictureSizes.grid ?? pictureSizes.thumb) : preview
  const [pictureSize, setPictureSize] = useState<{
    id: string
    width: number
    height: number
  } | null>(null)
  // A video has controls of its own.
  const photoOnly = photoOnlyWanted && !isVideo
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
    for (const tile of [next, previous]) {
      const url = withBase(tile?.primary.preview_url)
      if (url) new Image().src = url
    }
  }, [next, previous])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') onClose()
    else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === 'ArrowRight') step(1)
    else if (event.key.toLowerCase() === 'r' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (canTurn) onTurn(event.shiftKey ? 3 : 1)
    } else if (isDeleteKey(event.key)) {
      if (canTrash) onDelete()
    } else if (event.ctrlKey || event.metaKey) return
    else if (event.key.toLowerCase() === 'f' && !event.altKey && !isVideo) setPhotoOnly(!photoOnly)
    else if (event.key.toLowerCase() === 'e' && !event.altKey) {
      if (canExport) onExport()
    } else if (event.key.toLowerCase() === 'l' && !event.altKey && !event.shiftKey) onAdd()
    else if (event.key.toLowerCase() === 'i' && !event.altKey) onShowDetails()
    else if (event.key === '+' || event.key === '=') zoomRef.current?.zoomBy(1.5)
    else if (event.key === '-') zoomRef.current?.zoomBy(1 / 1.5)
    else if (event.key === '0') zoomRef.current?.zoomBy(0)
    else if (event.key === 'Tab') {
      const targets = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>('a, video, button:not(:disabled)') ?? []
      )
      const position = targets.indexOf(document.activeElement as HTMLElement)
      const next = position + (event.shiftKey ? -1 : 1)
      targets[(next + targets.length) % targets.length]?.focus()
    } else return
    event.preventDefault()
    event.stopPropagation()
  }

  // The project opens with the photo, so that it can be rated and edited at once.
  const inEditor = photo.on_phone ? { photo: photo.asset_id } : undefined
  const menuItems: MenuItem[] = [
    {
      key: 'info',
      label: t('Info'),
      icon: <InfoIcon className="h-5 w-5" />,
      shortcut: 'I',
      onSelect: onShowDetails,
    },
    ...(isVideo
      ? []
      : [
          {
            key: 'only',
            label: t('Only the photo'),
            shortcut: 'F',
            checked: photoOnly,
            onSelect: () => setPhotoOnly(!photoOnly),
          },
        ]),
    {
      key: 'add',
      separated: true,
      label: t('Add to project'),
      icon: <FolderPlusIcon className="h-5 w-5" />,
      shortcut: 'L',
      onSelect: onAdd,
    },
    ...(canExport
      ? [
          {
            key: 'export',
            label: t('Export'),
            icon: <ExportIcon className="h-5 w-5" />,
            shortcut: 'E',
            onSelect: onExport,
          },
        ]
      : []),
    ...(photo.projects ?? []).slice(0, 3).map((project) => ({
      key: project.project_id,
      label: t('Go to {title}', { title: project.title }),
      icon: <FolderIcon className="h-5 w-5" />,
      onSelect: () => navigate(`/projects/${project.project_id}`, { state: inEditor }),
    })),
    // A video stays as it was filmed.
    ...(!canTurn
      ? []
      : [
          {
            key: 'left',
            separated: true,
            label: t('Turn left'),
            icon: <TurnIcon left className="h-5 w-5" />,
            shortcut: t('Shift + R'),
            onSelect: () => onTurn(3),
          },
          {
            key: 'right',
            label: t('Turn right'),
            icon: <TurnIcon className="h-5 w-5" />,
            shortcut: 'R',
            onSelect: () => onTurn(1),
          },
        ]),
    ...(canChange
      ? [
          {
            key: 'date',
            separated: isVideo,
            label: t('Change date'),
            icon: <CalendarIcon className="h-5 w-5" />,
            onSelect: onChangeDate,
          },
        ]
      : []),
    ...(canTrash
      ? [
          {
            key: 'trash',
            separated: true,
            label: t('Move to trash'),
            icon: <TrashIcon className="h-5 w-5" />,
            shortcut: 'Delete',
            onSelect: onDelete,
          },
        ]
      : []),
  ]

  const position = `${index + 1} / ${total}`
  // Compact screens are swiped, and have no room to spare. Without controls there are the keys.
  // Beside the chat there is no room for words.
  const small = compact || narrow
  const buttonClass = `btn btn--photo ${small ? 'w-control px-0' : ''}`
  const iconClass = small ? 'h-5 w-5' : 'h-4 w-4'
  const stepButton = `absolute top-1/2 h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70 disabled:opacity-30 ${(compact && !isVideo) || photoOnly ? 'hidden' : 'flex'}`

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      // The assistant is beside it and must stay within reach.
      aria-modal={!asking}
      aria-label={photo.original_filename || t('Photo')}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className={`beside-assistant fixed inset-0 z-[70] flex flex-col text-white outline-none ${photoOnly ? 'bg-black' : 'safe-top safe-bottom safe-x bg-[#161513]'}`}
    >
      <div
        className={`h-14 flex-shrink-0 items-center gap-1 px-2 lg:gap-2 ${photoOnly ? 'hidden' : 'flex'}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('Back to the library')}
          className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full hover:bg-white/10"
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onChangeDate}
          disabled={!canChange}
          title={canChange ? t('Change capture date') : undefined}
          className="h-11 min-w-0 flex-1 rounded-lg text-left enabled:hover:bg-white/10"
        >
          <h2 className="truncate text-sm font-semibold">{photo.original_filename}</h2>
          <p className="truncate text-[11px] text-white/70 sm:text-xs">
            <span
              className={canChange ? 'underline decoration-dotted underline-offset-2' : undefined}
            >
              {photoDateLabel(photo)}
            </span>
            {compact ? ` · ${index + 1}/${total}` : ''}
            {!compact && photo.width && photo.height ? ` · ${photo.width} × ${photo.height}` : ''}
          </p>
        </button>
        {compact ? null : (
          <span className="flex-shrink-0 px-2 text-xs tabular-nums text-white/70">{position}</span>
        )}
        <AgentButton onPhoto compact={small} />
        <button
          type="button"
          onClick={onShowDetails}
          aria-label={t('Info')}
          title={t('Info (I)')}
          className={buttonClass}
        >
          <InfoIcon className={iconClass} aria-hidden="true" />
          {small ? null : t('Info')}
        </button>
        {canExport ? (
          <button
            type="button"
            onClick={onExport}
            aria-label={t('Export')}
            title={t('Export (E)')}
            className={buttonClass}
          >
            <ExportIcon className={iconClass} aria-hidden="true" />
            {small ? null : t('Export')}
          </button>
        ) : null}
        {canTrash ? (
          <button
            type="button"
            onClick={onDelete}
            aria-label={t('Move to trash')}
            title={t('Move to trash (Delete)')}
            className={buttonClass}
          >
            <TrashIcon className={iconClass} />
            {small ? null : t('Move to trash')}
          </button>
        ) : null}
      </div>

      {menuAt ? (
        <ContextMenu
          place={menuAt}
          label={t('Photo')}
          title={photo.original_filename}
          items={menuItems}
          onClose={closeMenu}
        />
      ) : null}
      <div
        className="relative min-h-0 flex-1"
        onContextMenu={(event) => {
          const place = menuPlace(event)
          if (place) setMenuAt(place)
        }}
      >
        {photoOnly ? (
          <div className="safe-top absolute right-2 top-2 z-10">
            <AgentButton onPhoto compact />
          </div>
        ) : null}
        {isVideo || photoOnly ? null : (
          <MissingPicture
            key={`missing-${photo.asset_id}`}
            {...pictureSizes}
            className="absolute inset-x-3 top-1 z-10"
          />
        )}
        {isVideo ? (
          <VideoPlayer
            key={photo.asset_id}
            assetId={photo.asset_id}
            name={photo.original_filename}
            poster={preview}
            onPhone={photo.on_phone}
          />
        ) : (
          <ZoomablePhoto
            ref={zoomRef}
            assetId={photo.asset_id}
            name={photo.original_filename}
            placeholder={placeholder}
            preview={preview}
            width={photo.width}
            height={photo.height}
            previous={neighbour(previous)}
            next={neighbour(next)}
            onSwipe={step}
            photoOnly={photoOnly}
            onPhotoOnlyChange={setPhotoOnly}
            onPhone={photo.on_phone}
            onLoaded={(size) => setPictureSize({ id: photo.asset_id, ...size })}
          />
        )}
        <button
          type="button"
          onClick={() => step(-1)}
          disabled={!hasPrevious}
          aria-label={t('Previous photo')}
          className={`${stepButton} left-3`}
        >
          <ChevronLeftIcon className="h-6 w-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={!hasNext}
          aria-label={t('Next photo')}
          className={`${stepButton} right-3`}
        >
          <ChevronRightIcon className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      {photo.on_phone ? (
        <p className={`flex-shrink-0 px-4 pt-3 text-footnote ${photoOnly ? 'hidden' : ''}`}>
          {photo.type === 'RAW'
            ? rawText(pictureSize?.id === photo.asset_id ? pictureSize : null)
            : photo.projects?.length
              ? t('Only this phone has it so far.')
              : t('Only this phone has it so far. Add it to a project to rate and edit it.')}
        </p>
      ) : null}
      <div
        className={`viewer-actions flex-shrink-0 items-center gap-2 overflow-x-auto p-3 ${photoOnly ? 'hidden' : 'flex'}`}
      >
        <button
          type="button"
          onClick={onAdd}
          title={t('Add to project (L)')}
          className="flex h-11 flex-shrink-0 items-center gap-2 rounded-full border border-white/40 px-4 text-sm font-medium hover:bg-white/10"
        >
          <FolderPlusIcon className="h-4 w-4" aria-hidden="true" />
          {t('Add to project')}
        </button>
        {!canTurn ? null : (
          <>
            <button
              type="button"
              onClick={() => onTurn(3)}
              aria-label={t('Turn left')}
              title={t('Turn left (Shift + R)')}
              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-white/40 hover:bg-white/10"
            >
              <TurnIcon left className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => onTurn(1)}
              aria-label={t('Turn right')}
              title={t('Turn right (R)')}
              className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full border border-white/40 hover:bg-white/10"
            >
              <TurnIcon className="h-5 w-5" />
            </button>
          </>
        )}
        {photo.projects?.map((project) => (
          <Link
            key={project.project_id}
            to={`/projects/${project.project_id}`}
            state={inEditor}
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
