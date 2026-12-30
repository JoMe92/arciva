import { PhoneIcon } from '../../shared/icons/PhoneIcon'
import ContextMenu from '../../components/ContextMenu'
import type { MenuItem } from '../../components/MenuEntries'
import type { MenuPlace } from '../../components/menuPlace'
import { commonCulling, SlidersIcon } from './components/MobileComponents'
import CullingRows from './components/CullingRows'
import type { InteractionPatch, Photo } from './types'
import TurnIcon from '../../components/TurnIcon'
import CollageIcon from '../../shared/icons/CollageIcon'
import FilmIcon from '../../shared/icons/FilmIcon'
import MapIcon from '../../shared/icons/MapIcon'
import TrashIcon from '../../shared/icons/TrashIcon'
import {
  CalendarIcon,
  CopyIcon,
  ExportIcon,
  FolderMinusIcon,
  FolderPlusIcon,
  InfoIcon,
  LabelIcon,
  LayoutListIcon,
  PasteIcon,
  PlusIcon,
  PreviewIcon,
  StackIcon,
} from './components/icons'
import { t } from '../../shared/i18n'
import { countPhotos } from '../../shared/countPhotos'
import { addToProjectLabel, newProjectLabel } from './components/photoActions'

const ICON = 'h-5 w-5'

/** What is undefined cannot be done with these photos now, and is left out. */
type PhotoActions = {
  onOpen?: () => void
  onEdit?: () => void
  onInfo?: () => void
  onPhotoOnly?: () => void
  photoOnly: boolean
  onCopyEdits?: () => void
  onPasteEdits?: () => void
  onPasteChosen?: () => void
  onTurn?: (quarters: 1 | 3) => void
  turnInEditor?: boolean
  onCompare?: () => void
  stack: { onStack?: () => void; onUnstack?: () => void; onToggle?: () => void; open: boolean }
  onChangeDate?: () => void
  onChangePlace?: () => void
  /** Marks the photos as from the phone, or takes the mark away. Missing if the server cannot. */
  onToggleSource?: () => void
  /** The other answer, if nobody knows it about some of them. */
  onNotFromPhone?: () => void
  onChangeKind?: () => void
  /** All of them are marked. */
  fromPhone?: boolean
  onChangeTexts?: () => void
  onChangeFilmData?: () => void
  onExport?: () => void
  onCompose?: () => void
  /** Puts the photos into another project, or with `create` into a new one. */
  onToProject?: (create: boolean) => void
  onRemove?: (target: 'project' | 'trash') => void
}

export function buildPhotoMenu(actions: PhotoActions, photos = 1): MenuItem[] {
  const { stack, onTurn, onToProject, onRemove } = actions
  type Entry = Omit<MenuItem, 'onSelect'> & { onSelect?: () => void }
  const groups: Entry[][] = [
    [
      {
        key: 'open',
        label: t('Open'),
        icon: <PreviewIcon className={ICON} />,
        shortcut: 'D',
        onSelect: actions.onOpen,
      },
      {
        key: 'edit',
        label: t('Edit'),
        icon: <SlidersIcon className={ICON} />,
        shortcut: 'Q',
        onSelect: actions.onEdit,
      },
      {
        key: 'info',
        label: t('Info'),
        icon: <InfoIcon className={ICON} />,
        shortcut: 'I',
        onSelect: actions.onInfo,
      },
      {
        key: 'only',
        label: t('Only the photo'),
        shortcut: 'F',
        checked: actions.photoOnly,
        onSelect: actions.onPhotoOnly,
      },
    ],
    [
      {
        key: 'copy',
        label: t('Copy edits'),
        icon: <CopyIcon className={ICON} />,
        shortcut: 'C',
        onSelect: actions.onCopyEdits,
      },
      {
        key: 'paste',
        label: t('Paste edits'),
        icon: <PasteIcon className={ICON} />,
        shortcut: 'V',
        onSelect: actions.onPasteEdits,
      },
      {
        key: 'paste-chosen',
        label: t('Paste some edits…'),
        icon: <PasteIcon className={ICON} />,
        shortcut: t('Shift + V'),
        onSelect: actions.onPasteChosen,
      },
    ],
    [
      {
        key: 'left',
        label: t('Turn left'),
        icon: <TurnIcon left className={ICON} />,
        shortcut: actions.turnInEditor ? undefined : t('Shift + R'),
        onSelect: onTurn && (() => onTurn(3)),
      },
      {
        key: 'right',
        label: t('Turn right'),
        icon: <TurnIcon className={ICON} />,
        shortcut: actions.turnInEditor ? undefined : 'R',
        onSelect: onTurn && (() => onTurn(1)),
      },
    ],
    [
      {
        key: 'compare',
        label: t('Compare'),
        icon: <LayoutListIcon className={ICON} />,
        shortcut: t('Shift + C'),
        onSelect: actions.onCompare,
      },
      {
        key: 'stack',
        label: t('Stack'),
        icon: <StackIcon className={ICON} />,
        shortcut: t('Ctrl + G'),
        onSelect: stack.onStack,
      },
      {
        key: 'open-stack',
        label: stack.open ? t('Close stack') : t('Open stack'),
        icon: <StackIcon className={ICON} />,
        shortcut: t('Shift + S'),
        onSelect: stack.onToggle,
      },
      {
        key: 'unstack',
        label: t('Dissolve stack'),
        icon: <StackIcon className={ICON} />,
        shortcut: t('Ctrl + Shift + G'),
        onSelect: stack.onUnstack,
      },
    ],
    [
      {
        key: 'date',
        label: t('Change capture date…'),
        icon: <CalendarIcon className={ICON} />,
        onSelect: actions.onChangeDate,
      },
      {
        key: 'place',
        label: t('Change place…'),
        icon: <MapIcon className={ICON} />,
        onSelect: actions.onChangePlace,
      },
      {
        key: 'source',
        label: actions.fromPhone ? t('Not from the phone') : t('From the phone'),
        icon: <PhoneIcon className={ICON} />,
        onSelect: actions.onToggleSource,
      },
      {
        key: 'not-source',
        label: t('Not from the phone'),
        icon: <PhoneIcon className={ICON} />,
        onSelect: actions.onNotFromPhone,
      },
      {
        key: 'kind',
        label: t('Kind of photo…'),
        icon: <LayoutListIcon className={ICON} />,
        onSelect: actions.onChangeKind,
      },
      {
        key: 'texts',
        label: t('Title and keywords…'),
        icon: <LabelIcon className={ICON} />,
        onSelect: actions.onChangeTexts,
      },
      {
        key: 'film-data',
        label: t('Film data…'),
        icon: <FilmIcon className={ICON} />,
        onSelect: actions.onChangeFilmData,
      },
      {
        key: 'export',
        label: t('Export…'),
        icon: <ExportIcon className={ICON} />,
        shortcut: 'E',
        onSelect: actions.onExport,
      },
      {
        key: 'compose',
        label: t('New collage, book or film…'),
        icon: <CollageIcon className={ICON} />,
        onSelect: actions.onCompose,
      },
    ],
    [
      {
        key: 'to-project',
        label: addToProjectLabel(photos),
        icon: <FolderPlusIcon className={ICON} />,
        onSelect: onToProject && (() => onToProject(false)),
      },
      {
        key: 'new-project',
        label: newProjectLabel(photos),
        icon: <PlusIcon className={ICON} />,
        onSelect: onToProject && (() => onToProject(true)),
      },
    ],
    [
      {
        key: 'remove',
        danger: true,
        label: t('Remove from project'),
        icon: <FolderMinusIcon className={ICON} />,
        shortcut: 'Delete',
        onSelect: onRemove && (() => onRemove('project')),
      },
      {
        key: 'trash',
        danger: true,
        label: t('Move to trash'),
        icon: <TrashIcon className={ICON} />,
        onSelect: onRemove && (() => onRemove('trash')),
      },
    ],
  ]
  return groups.flatMap((group) =>
    group
      .flatMap(({ onSelect, ...entry }) => (onSelect ? [{ ...entry, onSelect }] : []))
      .map((entry, index) => ({ ...entry, separated: index === 0 }))
  )
}

/** The menu of the selected photos in a project. */
export default function PhotoMenu({
  place,
  photos,
  onRate,
  actions,
  onClose,
}: {
  place: MenuPlace
  photos: Photo[]
  onRate: (patch: InteractionPatch) => void
  actions: PhotoActions
  onClose: () => void
}) {
  return (
    <ContextMenu
      place={place}
      label={t('Photo')}
      title={photos.length > 1 ? countPhotos(photos.length) : photos[0].name}
      top={
        <CullingRows
          value={commonCulling(photos)}
          onChange={(patch) => {
            onClose()
            onRate(patch)
          }}
        />
      }
      items={buildPhotoMenu(actions, photos.length)}
      onClose={onClose}
    />
  )
}
