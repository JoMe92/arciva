import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import ActionBar, { type BarAction } from '../../../components/ActionBar'
import PhotoSteps from '../../../components/PhotoSteps'
import ContextMenu from '../../../components/ContextMenu'
import { MoreIcon, OverflowMenu } from '../../../components/OverflowMenu'
import type { MenuItem } from '../../../components/MenuEntries'
import { menuPlace, type MenuPlace } from '../../../components/menuPlace'
import { PHOTO_ZOOM_STEP } from '../../../shared/photoPixels'
import { isDeleteKey } from '../../../shared/keyboard'
import { trapTab } from '../../../shared/trapTab'
import { ImageHistory } from '../../../shared/recentImages'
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
  ExportIcon,
  FolderIcon,
  FolderPlusIcon,
  InfoIcon,
  LabelIcon,
} from '../../workspace/components/icons'
import VideoPlayer from '../../../shared/components/VideoPlayer'
import ZoomablePhoto, { type ZoomHandle } from './ZoomablePhoto'
import { projectVersions } from '../projectVersions'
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
  tileAt?: (index: number) => HubTile | undefined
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
  tileAt,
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
  const at = (position: number) => (tileAt ? tileAt(position) : tiles[position])
  const tile = useKnownTile(at(index)!, { projectId })
  const { primary: photo, assetIds } = tile
  const previous = useKnownTile(at(index - 1), { projectId })
  const next = useKnownTile(at(index + 1), { projectId })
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
  const cached = React.useContext(ImageHistory).get(pictureSizes.thumb)
  const placeholder =
    preview === pictureSizes.preview ? (cached ?? pictureSizes.grid ?? pictureSizes.thumb) : preview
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
  const hasPrevious = Boolean(previous)
  const hasNext = Boolean(next)

  const step = (delta: number) => {
    if (delta < 0 ? hasPrevious : hasNext) onIndexChange(index + delta)
  }

  // Focus moves into the viewer and back to the tile afterwards.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialogRef.current?.focus()
    return () => previous?.focus({ preventScroll: true })
  }, [])

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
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
    else if (event.key.toLowerCase() === 'f' && !event.altKey && !isVideo) {
      if (!event.repeat) {
        // The key may have come from a button that is about to disappear.
        event.currentTarget.focus({ preventScroll: true })
        setPhotoOnly(!photoOnly)
      }
    } else if (event.key.toLowerCase() === 'e' && !event.altKey) onExport?.()
    else if (event.key.toLowerCase() === 'l' && !event.altKey && !event.shiftKey) onAdd?.()
    else if (event.key.toLowerCase() === 'i' && !event.altKey) onShowDetails?.()
    else if (event.key === '+' || event.key === '=') zoomRef.current?.zoomBy(PHOTO_ZOOM_STEP)
    else if (event.key === '-') zoomRef.current?.zoomBy(1 / PHOTO_ZOOM_STEP)
    else if (event.key === '0') zoomRef.current?.zoomBy(0)
    else return trapTab(event, dialogRef.current)
    event.preventDefault()
    event.stopPropagation()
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
      label: t('Add to project…'),
      buttonLabel: t('Add to project'),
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
      label: t('Export…'),
      buttonLabel: t('Export'),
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
  const projects = inTrash ? [] : projectVersions(tile, navigate, feedback)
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
  // Beside the chat there is no room for words.
  const small = compact || narrow
  const buttonClass = `btn btn--photo ${small ? 'w-control px-0' : ''}`
  // After a jump the absolute index can exceed the number of loaded photos.
  // Give the arrows just the current photo and its loaded neighbours.
  const stepIndex = Number(hasPrevious)
  const steps = photoOnly ? null : (
    <PhotoSteps
      index={stepIndex}
      count={stepIndex + 1 + Number(hasNext)}
      onChange={(to) => step(to - stepIndex)}
      onPhoto
    />
  )

  return createPortal(
    <div
      ref={dialogRef}
      role="dialog"
      // The assistant is beside it and must stay within reach.
      aria-modal={!asking}
      aria-label={photo.original_filename || t('Photo')}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className={`beside-assistant fixed inset-0 z-(--layer-popover) flex flex-col bg-photo-backdrop text-on-photo outline-none ${photoOnly ? '' : 'safe-top safe-bottom safe-x'}`}
    >
      <div
        inert={photoOnly}
        className={`phone-bar h-14 flex-shrink-0 items-center gap-1 px-2 lg:gap-2 ${photoOnly ? 'hidden' : 'flex'}`}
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
          <p className="truncate text-[11px] text-on-photo/70 sm:text-xs">
            {compact ? <span aria-live="polite">{position} · </span> : null}
            {photoDateLabel(photo)}
            {!compact && photo.width && photo.height
              ? ` · ${formatSize(photo.width, photo.height)}`
              : ''}
          </p>
        </div>
        {compact ? steps : null}
        {inTrash ? null : <AgentButton onPhoto compact={small} />}
        {/* On a phone, they are at the bottom, in reach of the thumb. */}
        {compact
          ? null
          : actions
              .filter(({ key, more }) => !more && key !== 'add')
              .map(({ key, label, buttonLabel = label, icon, shortcut, onSelect }) => (
                <button
                  key={key}
                  type="button"
                  onClick={onSelect}
                  aria-label={buttonLabel}
                  title={shortcut ? `${buttonLabel} (${shortcut})` : buttonLabel}
                  className={buttonClass}
                >
                  {icon}
                  {small ? null : buttonLabel}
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
            workspace
            ref={zoomRef}
            controls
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
      </div>

      {!photoOnly && !isVideo && projects.length ? (
        <p className="flex-shrink-0 px-4 py-1 text-footnote text-white/80">
          {photo.exported
            ? t('Imported export without project edits.')
            : t('Original without project edits.')}{' '}
          {compact ? t('Choose a project under More.') : t('Choose a project to see its version.')}
        </p>
      ) : null}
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
      {!photoOnly && galleries && feedback && feedbackActive({ ...feedback, mine: undefined }) ? (
        <FeedbackLinks
          ids={assetIds}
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
      ) : (
        <div className="viewer-actions flex shrink-0 items-center gap-2 px-3">
          <span aria-live="polite" className="shrink-0 py-3 text-xs tabular-nums text-on-photo/70">
            {position}
          </span>
          {steps}
          {onAdd ? (
            <div className="flex min-w-0 items-center gap-2 overflow-x-auto p-3">
              <button
                type="button"
                onClick={onAdd}
                title={t('Add to project (L)')}
                className="btn btn--photo border-on-photo/40"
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
                    className="icon-button icon-button--photo border-on-photo/40"
                  >
                    <TurnIcon left className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onTurn(1)}
                    aria-label={t('Turn right')}
                    title={t('Turn right (R)')}
                    className="icon-button icon-button--photo border-on-photo/40"
                  >
                    <TurnIcon className="h-5 w-5" />
                  </button>
                </>
              )}
              {projects.map(({ key, to, state, title, label, hint }) => (
                <Link
                  key={key}
                  to={to}
                  state={state}
                  title={label}
                  className="btn btn--photo max-w-full bg-on-photo/10 hover:bg-on-photo/20"
                >
                  <FolderIcon className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
                  <span className="truncate">{title}</span>{' '}
                  {hint ? <span className="text-footnote text-on-photo/80">{hint}</span> : null}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>,
    document.body
  )
}
