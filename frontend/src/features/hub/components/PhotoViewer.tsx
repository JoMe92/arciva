import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import ActionBar, { type BarAction } from '../../../components/ActionBar'
import ContextMenu from '../../../components/ContextMenu'
import { MoreIcon, OverflowMenu } from '../../../components/OverflowMenu'
import type { MenuItem } from '../../../components/MenuEntries'
import { menuPlace, type MenuPlace } from '../../../components/menuPlace'
import { isDeleteKey } from '../../../shared/keyboard'
import { withBase } from '../../../shared/api/base'
import type { FeedbackGallery } from '../../../shared/api/galleries'
import { feedbackActive } from '../../galleries/ClientFeedbackFilters'
import FeedbackLinks from './FeedbackLinks'
import TurnIcon from '../../../components/TurnIcon'
import { AgentButton } from '../../agent/Agent'
import { useNarrowPage } from '../../agent/agentSize'
import { useAgentOpen } from '../../agent/agentStore'
import { useCompactLayout } from '../../../shared/hooks/useCompactLayout'
import MapIcon from '../../../shared/icons/MapIcon'
import TrashIcon from '../../../shared/icons/TrashIcon'
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ExportIcon,
  FolderIcon,
  FolderPlusIcon,
  InfoIcon,
  LabelIcon,
} from '../../workspace/components/icons'
import VideoPlayer from '../../../shared/components/VideoPlayer'
import ZoomablePhoto, { type ZoomHandle } from './ZoomablePhoto'
import { useKnownTile } from '../lightPhotos'
import type { HubFilterState, HubTile } from '../types'
import { photoDateLabel } from '../utils'
import { canDo } from '../../../shared/library'
import { needsServer } from '../../../shared/native'
import MissingPicture, { useBestPicture } from '../../phone/MissingPicture'
import { DiscardNote } from '../../ai/discard'
import { suggestsDiscard } from '../discardPhotos'
import { rawText } from '../../phone/rawText'
import { formatNumber, formatSize } from '../../../shared/format'
import { t } from '../../../shared/i18n'

const neighbour = (tile: HubTile | undefined) => {
  if (!tile) return null
  const { asset_id: id, preview_url, grid_url, thumb_url } = tile.primary
  const placeholder = withBase(grid_url ?? thumb_url)
  return { id, src: withBase(preview_url) ?? placeholder, placeholder }
}

type PhotoViewerProps = {
  tiles: HubTile[]
  projectId?: string
  feedback?: HubFilterState['feedback']
  galleries?: FeedbackGallery[]
  index: number
  /** Photos in the source, including those that are not loaded yet. */
  total: number
  onIndexChange: (index: number) => void
  /** Where "Back" leads to. */
  backLabel?: string
  /** What is missing is not offered. The trash can only restore and delete. */
  onRestore?: () => void
  onAdd?: () => void
  onTurn?: (quarters: 1 | 3) => void
  onChangeDate?: () => void
  onChangePlace?: () => void
  onChangeTexts?: () => void
  onExport?: () => void
  onShowDetails?: () => void
  onDelete: () => void
  /** Without it, the server does not suggest to delete photos. */
  onKeep?: () => void
  onClose: () => void
}

type ViewerAction = BarAction & { shortcut?: string; separated?: boolean }

/** Shows one photo of the library or the trash on the whole screen, with its projects. */
export default function PhotoViewer({
  tiles,
  projectId,
  feedback,
  galleries,
  index,
  total,
  onIndexChange,
  backLabel = t('Back to the library'),
  onRestore,
  onAdd,
  onShowDetails,
  onDelete,
  onKeep,
  onClose,
  ...given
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
  const { primary: photo } = useKnownTile(tiles[index], { projectId })
  const previous = useKnownTile(tiles[index - 1] as HubTile | undefined, { projectId })
  const next = useKnownTile(tiles[index + 1] as HubTile | undefined, { projectId })
  const inTrash = Boolean(onRestore)
  const isVideo = photo.type === 'VIDEO'
  // Some things need the server, which does not have a photo of the phone yet.
  const alone = needsServer()
  const canTrash = alone || canDo('trash', photo)
  const pictureSizes = {
    thumb: withBase(photo.thumb_url),
    grid: withBase(photo.grid_url),
    preview: withBase(photo.preview_url),
    placeholder: photo.placeholder,
  }
  const preview = useBestPicture(pictureSizes) ?? null
  const placeholder =
    preview === pictureSizes.preview ? (pictureSizes.grid ?? pictureSizes.thumb) : preview
  const onExport = canDo('server-export', photo) ? given.onExport : undefined
  const onTurn = canDo('turn', photo) ? given.onTurn : undefined
  const changes = canDo('details', photo) ? given : {}
  const { onChangeDate, onChangePlace, onChangeTexts } = changes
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
    if (event.key === 'Escape') {
      // One thing with each press, the innermost first.
      if (photoOnly) setPhotoOnly(false)
      else onClose()
    } else if (event.key === 'ArrowLeft') step(-1)
    else if (event.key === 'ArrowRight') step(1)
    else if (event.key.toLowerCase() === 'r' && !event.ctrlKey && !event.metaKey && !event.altKey)
      onTurn?.(event.shiftKey ? 3 : 1)
    else if (isDeleteKey(event.key)) {
      if (canTrash) onDelete()
    } else if (event.ctrlKey || event.metaKey) return
    else if (event.key.toLowerCase() === 'f' && !event.altKey && !isVideo) setPhotoOnly(!photoOnly)
    else if (event.key.toLowerCase() === 'e' && !event.altKey) onExport?.()
    else if (event.key.toLowerCase() === 'l' && !event.altKey && !event.shiftKey) onAdd?.()
    else if (event.key.toLowerCase() === 'i' && !event.altKey) onShowDetails?.()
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
  const { project: comparison, mine, ...criteria } = feedback ?? {}
  const inEditor = (project: string) => {
    if (!feedback) return photo.on_phone ? { photo: photo.asset_id } : undefined
    const filter = project === comparison ? { ...criteria, mine } : criteria
    return { photo: photo.asset_id, feedback: feedbackActive(filter) ? filter : undefined }
  }
  const deleteLabel = inTrash ? t('Delete for good') : alone ? t('Remove…') : t('Move to trash')
  const actions: ViewerAction[] = []
  if (onRestore)
    actions.push({
      key: 'restore',
      label: t('Restore'),
      icon: <TurnIcon left className="h-5 w-5" />,
      onSelect: onRestore,
    })
  if (onAdd)
    actions.push({
      key: 'add',
      label: t('Add to project'),
      shortLabel: t('Add'),
      icon: <FolderPlusIcon className="h-5 w-5" />,
      shortcut: 'L',
      onSelect: onAdd,
    })
  if (onShowDetails)
    actions.push({
      key: 'info',
      label: t('Info'),
      icon: <InfoIcon className="h-5 w-5" />,
      shortcut: 'I',
      onSelect: onShowDetails,
    })
  if (onExport)
    actions.push({
      key: 'export',
      label: t('Export'),
      icon: <ExportIcon className="h-5 w-5" />,
      shortcut: 'E',
      onSelect: onExport,
    })
  // A video stays as it was filmed.
  if (onTurn && !isVideo)
    actions.push(
      {
        key: 'left',
        more: true,
        separated: true,
        label: t('Turn left'),
        icon: <TurnIcon left className="h-5 w-5" />,
        shortcut: t('Shift + R'),
        onSelect: () => onTurn(3),
      },
      {
        key: 'right',
        more: true,
        label: t('Turn right'),
        icon: <TurnIcon className="h-5 w-5" />,
        shortcut: 'R',
        onSelect: () => onTurn(1),
      }
    )
  const facts: ViewerAction[] = []
  if (onChangeDate)
    facts.push({
      key: 'date',
      more: true,
      separated: true,
      label: t('Change capture date…'),
      icon: <CalendarIcon className="h-5 w-5" />,
      onSelect: onChangeDate,
    })
  if (onChangePlace)
    facts.push({
      key: 'place',
      more: true,
      label: t('Change place…'),
      icon: <MapIcon className="h-5 w-5" />,
      onSelect: onChangePlace,
    })
  if (onChangeTexts)
    facts.push({
      key: 'texts',
      more: true,
      label: t('Title and keywords…'),
      icon: <LabelIcon className="h-5 w-5" />,
      onSelect: onChangeTexts,
    })
  const projects: ViewerAction[] = inTrash
    ? []
    : (photo.projects ?? []).slice(0, 3).map((project, position) => ({
        key: project.project_id,
        more: true,
        separated: !position,
        label: t('Go to {title}', { title: project.title }),
        icon: <FolderIcon className="h-5 w-5" />,
        onSelect: () =>
          navigate(`/projects/${project.project_id}`, { state: inEditor(project.project_id) }),
      }))
  const remove: ViewerAction = {
    key: 'trash',
    separated: true,
    danger: true,
    label: deleteLabel,
    shortLabel: inTrash ? t('Delete') : alone ? t('Remove…') : t('Trash'),
    icon: <TrashIcon className="h-5 w-5" />,
    shortcut: 'Delete',
    onSelect: onDelete,
  }
  const ending = canTrash ? [remove] : []
  const allActions = [...actions, ...facts, ...projects, ...ending]
  const menuItems: MenuItem[] = [
    ...actions,
    ...facts,
    ...projects,
    ...(isVideo
      ? []
      : [
          {
            key: 'only',
            separated: true,
            label: t('Only the photo'),
            shortcut: 'F',
            checked: photoOnly,
            onSelect: () => setPhotoOnly(!photoOnly),
          },
        ]),
    ...ending,
  ]

  const position = t('{value} of {value2}', {
    value: formatNumber(index + 1),
    value2: formatNumber(total),
  })
  // Compact screens are swiped, and have no room to spare. Without controls there are the keys.
  // Beside the chat there is no room for words.
  const small = compact || narrow
  const buttonClass = `btn btn--photo ${small ? 'w-control px-0' : ''}`
  const stepButton = `icon-button icon-button--photo absolute top-1/2 -translate-y-1/2 ${(compact && !isVideo) || photoOnly ? 'hidden' : ''}`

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
          aria-label={backLabel}
          title={backLabel}
          className="icon-button icon-button--photo"
        >
          <ChevronLeftIcon className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 px-1">
          <h2 className="truncate text-sm font-semibold">{photo.original_filename}</h2>
          <p className="truncate text-[11px] text-white/70 sm:text-xs">
            {photoDateLabel(photo)}
            {compact ? ` · ${position}` : ''}
            {!compact && photo.width && photo.height
              ? ` · ${formatSize(photo.width, photo.height)}`
              : ''}
          </p>
        </div>
        {compact ? null : (
          <span className="flex-shrink-0 px-2 text-xs tabular-nums text-white/70">{position}</span>
        )}
        {inTrash ? null : <AgentButton onPhoto compact={small} />}
        {/* On a phone, they are at the bottom, in reach of the thumb. */}
        {compact
          ? null
          : actions
              .filter(({ key, more }) => !more && key !== 'add')
              .map(({ key, label, icon, shortcut, onSelect }) => (
                <button
                  key={key}
                  type="button"
                  onClick={onSelect}
                  aria-label={label}
                  title={shortcut ? `${label} (${shortcut})` : label}
                  className={buttonClass}
                >
                  {icon}
                  {small ? null : label}
                </button>
              ))}
        {!compact && facts.length ? (
          <OverflowMenu
            items={facts}
            trigger={{
              className: buttonClass,
              content: (
                <>
                  <MoreIcon className="h-5 w-5" aria-hidden="true" />
                  {small ? null : t('More')}
                </>
              ),
            }}
          />
        ) : null}
        {compact || !canTrash ? null : (
          <button
            type="button"
            onClick={onDelete}
            aria-label={deleteLabel}
            title={`${deleteLabel} (${t('Delete', undefined, 'key')})`}
            // Apart from the others, so that nobody hits it by mistake.
            className={`${buttonClass} ml-3 lg:ml-6`}
          >
            <TrashIcon className="h-5 w-5" />
            {small ? null : deleteLabel}
          </button>
        )}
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
          title={t('Previous photo (←)')}
          className={`${stepButton} left-3`}
        >
          <ChevronLeftIcon className="h-6 w-6" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => step(1)}
          disabled={!hasNext}
          aria-label={t('Next photo')}
          title={t('Next photo (→)')}
          className={`${stepButton} right-3`}
        >
          <ChevronRightIcon className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      {photo.on_phone && (photo.type === 'RAW' || !photo.projects?.length || !needsServer()) ? (
        <p className={`flex-shrink-0 px-4 pt-3 text-footnote ${photoOnly ? 'hidden' : ''}`}>
          {photo.type === 'RAW'
            ? rawText(pictureSize?.id === photo.asset_id ? pictureSize : null)
            : photo.projects?.length
              ? t('Only this phone has it so far.')
              : needsServer()
                ? t('Add it to a project to rate and edit it.')
                : t('Only this phone has it so far. Add it to a project to rate and edit it.')}
        </p>
      ) : null}
      {onKeep && suggestsDiscard(photo) && canDo('ai', photo) ? (
        <div className={`flex-shrink-0 px-3 pt-3 ${photoOnly ? 'hidden' : ''}`}>
          <DiscardNote key={photo.asset_id} assetId={photo.asset_id} onKeep={onKeep} onPhoto />
        </div>
      ) : null}
      {!photoOnly && galleries && feedback && feedbackActive(criteria) ? (
        <FeedbackLinks
          ids={tiles[index].assetIds}
          criteria={{ ...feedback, project: projectId }}
          galleries={galleries}
        />
      ) : null}
      {photoOnly ? null : compact ? (
        <ActionBar
          actions={allActions}
          disabled={false}
          rail={false}
          onPhoto
          label={t('Photo')}
          className="viewer-actions"
        />
      ) : onAdd ? (
        <div className="viewer-actions flex flex-shrink-0 items-center gap-2 overflow-x-auto p-3">
          <button
            type="button"
            onClick={onAdd}
            title={t('Add to project (L)')}
            className="btn btn--photo border-white/40"
          >
            <FolderPlusIcon className="h-4 w-4" aria-hidden="true" />
            {t('Add to project')}
          </button>
          {isVideo || !onTurn ? null : (
            <>
              <button
                type="button"
                onClick={() => onTurn(3)}
                aria-label={t('Turn left')}
                title={t('Turn left (Shift + R)')}
                className="icon-button icon-button--photo border-white/40"
              >
                <TurnIcon left className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => onTurn(1)}
                aria-label={t('Turn right')}
                title={t('Turn right (R)')}
                className="icon-button icon-button--photo border-white/40"
              >
                <TurnIcon className="h-5 w-5" />
              </button>
            </>
          )}
          {photo.projects?.map((project) => (
            <Link
              key={project.project_id}
              to={`/projects/${project.project_id}`}
              state={inEditor(project.project_id)}
              className="btn btn--photo max-w-full bg-white/10 hover:bg-white/20"
            >
              <FolderIcon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
              <span className="truncate">{project.title}</span>
            </Link>
          ))}
        </div>
      ) : null}
    </div>,
    document.body
  )
}
