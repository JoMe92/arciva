import { PhoneIcon } from '../../../shared/icons/PhoneIcon'
import type { MergeKind } from '../../../shared/api/photoMerges'
import type { MenuItem } from '../../../components/MenuEntries'
import TurnIcon from '../../../components/TurnIcon'
import UprightIcon from '../../../components/UprightIcon'
import CollageIcon from '../../../shared/icons/CollageIcon'
import FilmIcon from '../../../shared/icons/FilmIcon'
import LinkIcon from '../../../shared/icons/LinkIcon'
import MapIcon from '../../../shared/icons/MapIcon'
import TrashIcon from '../../../shared/icons/TrashIcon'
import {
  CalendarIcon,
  CopyIcon,
  FolderMinusIcon,
  FolderPlusIcon,
  FrameIcon,
  LabelIcon,
  LayoutListIcon,
  MergeIcon,
  PanoramaIcon,
  PasteIcon,
  PlusIcon,
  PrintIcon,
  StackIcon,
} from './icons'
import { count, t } from '../../../shared/i18n'
import { canDo } from '../../../shared/library'

/** What can be done with the open or the selected photos. Undefined: not at the moment. */
export type PhotoActions = {
  selectedCount: number
  /**
   * How many photos are shown. Undefined while they are not all known. What is made out of
   * several photos takes all of them unless some are selected.
   */
  shownCount?: number
  onOpenSocialExport?: () => void
  /** Starts a collage, book or film. */
  onCompose?: () => void
  onPrint?: () => void
  onShareGallery?: () => void
  onCopyEdits?: () => void
  onPasteEdits?: () => void
  /** Asks which of the copied edits to paste. */
  onPasteChosen?: () => void
  /** Quarters of a full turn, clockwise. */
  onTurn?: (quarters: 1 | 3) => void
  turnInEditor?: boolean
  onUpright?: () => void
  onChangeDate?: () => void
  onChangePlace?: () => void
  /** Marks the photos as from the phone, or takes the mark away. Missing if the server cannot. */
  onToggleSource?: () => void
  onNotFromPhone?: () => void
  /** Only for photos of a phone. */
  onChangeKind?: () => void
  /** All of them are marked. */
  fromPhone?: boolean
  onChangeTexts?: () => void
  onChangeFilmData?: () => void
  /** Makes one photo out of the selected ones. */
  /** Left out where a button for it is in sight. */
  onCompare?: () => void
  onMerge?: (kind: MergeKind) => void
  /** What can be done with stacks of the selected photos. */
  stack?: {
    onStack?: () => void
    onUnstack?: () => void
    onToggle?: () => void
    onPutOnTop?: () => void
    open: boolean
  }
  /** Puts the photos into another project, or with `create` into a new one. */
  onToProject?: (create: boolean) => void
  onRemove?: (target: 'project' | 'trash') => void
}

/** Both say how many photos go to the other project, like the other actions for several. */
export const addToProjectLabel = (photos: number) =>
  count(photos, 'Add this photo to project…', 'Add {n} photos to project…')

export const newProjectLabel = (photos: number) =>
  count(photos, 'New project from this photo…', 'New project from {n} photos…')

/** What cannot be done at the moment would only hide the rest. */
export const usable = (items: MenuItem[]) =>
  items.filter((item) => item.checked !== undefined || !item.disabled)

/** A group of its own in a longer menu. */
export const apart = (items: MenuItem[]) =>
  items.map((item, index) => (index ? item : { ...item, separated: true }))

/** How many photos a gallery or a slideshow takes: one selected photo is not a choice. */
const severalCount = ({
  selectedCount,
  shownCount,
}: Pick<PhotoActions, 'selectedCount' | 'shownCount'>) =>
  selectedCount > 1 ? selectedCount : shownCount

export function slideshowLabel(of: Pick<PhotoActions, 'selectedCount' | 'shownCount'>) {
  const photos = severalCount(of)
  return photos
    ? count(photos, 'Slideshow of {n} photo', 'Slideshow of {n} photos')
    : t('Slideshow')
}

/** Makes something out of the photos for others. */
export function shareItems({
  selectedCount,
  shownCount,
  onOpenSocialExport,
  onCompose,
  onPrint,
  onShareGallery,
}: PhotoActions): MenuItem[] {
  const printed = selectedCount || shownCount
  const shared = severalCount({ selectedCount, shownCount })
  return usable([
    ...(onOpenSocialExport
      ? [
          {
            key: 'canvas',
            label: t('Social media image…'),
            icon: <FrameIcon className="h-5 w-5" />,
            onSelect: onOpenSocialExport,
            disabled: !selectedCount,
          },
        ]
      : []),
    ...(onCompose
      ? [
          {
            key: 'compose',
            label: t('New collage, book or film…'),
            icon: <CollageIcon className="h-5 w-5" />,
            onSelect: onCompose,
          },
        ]
      : []),
    {
      key: 'print',
      label: printed ? count(printed, 'Print {n} photo…', 'Print {n} photos…') : t('Print…'),
      icon: <PrintIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => onPrint?.(),
      disabled: !onPrint,
    },
    {
      key: 'share-gallery',
      label: shared
        ? count(shared, 'Share gallery of {n} photo…', 'Share gallery of {n} photos…')
        : t('Share gallery…'),
      icon: <LinkIcon className="h-5 w-5" />,
      onSelect: () => onShareGallery?.(),
      disabled: !onShareGallery,
    },
  ])
}

/** Changes the photos themselves. */
export function photoItems(actions: PhotoActions): MenuItem[] {
  const { edits, info, organize, remove } = photoItemGroups(actions)
  return [...edits, ...info, ...organize, ...remove]
}

/** The open photo on a phone shows these groups on separate tabs. */
export function photoItemGroups({
  selectedCount,
  onCopyEdits,
  onPasteEdits,
  onPasteChosen,
  onTurn,
  turnInEditor,
  onUpright,
  onChangeDate,
  onChangePlace,
  onToggleSource,
  onNotFromPhone,
  onChangeKind,
  fromPhone,
  onChangeTexts,
  onChangeFilmData,
  onCompare,
  onMerge,
  stack,
  onToProject,
  onRemove,
}: PhotoActions) {
  const edits = usable([
    {
      key: 'copy-edits',
      shortcut: 'C',
      label: t('Copy edits'),
      icon: <CopyIcon className="h-5 w-5" />,
      onSelect: () => onCopyEdits?.(),
      disabled: !onCopyEdits,
    },
    {
      key: 'paste-edits',
      shortcut: 'V',
      label:
        onPasteEdits && selectedCount > 1
          ? t('Paste edits to {selectedCount} photos', { selectedCount })
          : t('Paste edits'),
      icon: <PasteIcon className="h-5 w-5" />,
      onSelect: () => onPasteEdits?.(),
      disabled: !onPasteEdits,
    },
    {
      key: 'paste-chosen',
      shortcut: t('Shift + V'),
      label: t('Paste some edits…'),
      icon: <PasteIcon className="h-5 w-5" />,
      onSelect: () => onPasteChosen?.(),
      disabled: !onPasteChosen,
    },
    ...([3, 1] as const).map((quarters) => ({
      key: `turn-${quarters}`,
      shortcut: turnInEditor ? undefined : quarters === 1 ? 'R' : t('Shift + R'),
      separated: quarters === 3,
      label: quarters === 1 ? t('Turn right') : t('Turn left'),
      icon: <TurnIcon left={quarters === 3} className="h-5 w-5" />,
      onSelect: () => onTurn?.(quarters),
      disabled: !onTurn,
    })),
    {
      key: 'upright',
      label: t('Turn upright'),
      icon: <UprightIcon className="h-5 w-5" />,
      onSelect: () => onUpright?.(),
      disabled: !onUpright,
    },
  ])
  const info = usable([
    {
      key: 'date',
      label: t('Change capture date…'),
      icon: <CalendarIcon className="h-5 w-5" />,
      onSelect: () => onChangeDate?.(),
      disabled: !onChangeDate,
    },
    {
      key: 'place',
      label: t('Change place…'),
      icon: <MapIcon className="h-5 w-5" />,
      onSelect: () => onChangePlace?.(),
      disabled: !onChangePlace,
    },
    ...(onToggleSource
      ? [
          {
            key: 'source',
            label: fromPhone ? t('Not from the phone') : t('From the phone'),
            icon: <PhoneIcon className="h-5 w-5" />,
            onSelect: onToggleSource,
          },
        ]
      : []),
    ...(onNotFromPhone
      ? [
          {
            key: 'not-source',
            label: t('Not from the phone'),
            icon: <PhoneIcon className="h-5 w-5" />,
            onSelect: onNotFromPhone,
          },
        ]
      : []),
    ...(onChangeKind
      ? [
          {
            key: 'kind',
            label: t('Kind of photo…'),
            icon: <LayoutListIcon className="h-5 w-5" />,
            onSelect: onChangeKind,
          },
        ]
      : []),
    {
      key: 'texts',
      label: t('Title and keywords…'),
      icon: <LabelIcon className="h-5 w-5" />,
      onSelect: () => onChangeTexts?.(),
      disabled: !onChangeTexts,
    },
    {
      key: 'film-data',
      label: t('Film data…'),
      icon: <FilmIcon className="h-5 w-5" />,
      onSelect: () => onChangeFilmData?.(),
      disabled: !onChangeFilmData,
    },
  ])
  const organize = usable([
    {
      key: 'compare',
      shortcut: t('Shift + C'),
      separated: true,
      label: t('Compare {selectedCount} photos', { selectedCount }),
      icon: <LayoutListIcon className="h-5 w-5" />,
      onSelect: () => onCompare?.(),
      disabled: !onCompare,
    },
    {
      key: 'merge-hdr',
      separated: !onCompare,
      label: t('Merge to HDR…'),
      icon: <MergeIcon className="h-5 w-5" />,
      onSelect: () => onMerge?.('hdr'),
      disabled: !onMerge,
    },
    {
      key: 'merge-panorama',
      label: t('Merge to panorama…'),
      icon: <PanoramaIcon className="h-5 w-5" />,
      onSelect: () => onMerge?.('panorama'),
      disabled: !onMerge,
    },
    {
      key: 'make-stack',
      shortcut: t('Ctrl + G'),
      separated: true,
      label: t('Stack {selectedCount} photos', { selectedCount }),
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onStack?.(),
      disabled: !stack?.onStack,
    },
    {
      key: 'open-stack',
      shortcut: t('Shift + S'),
      separated: !stack?.onStack,
      label: stack?.open ? t('Close stack') : t('Open stack'),
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onToggle?.(),
      disabled: !stack?.onToggle,
    },
    {
      key: 'stack-top',
      label: t('Put on top of the stack'),
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onPutOnTop?.(),
      disabled: !stack?.onPutOnTop,
    },
    {
      key: 'unstack',
      shortcut: t('Ctrl + Shift + G'),
      label: t('Dissolve stack'),
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onUnstack?.(),
      disabled: !stack?.onUnstack,
    },
    {
      key: 'to-project',
      separated: true,
      label: addToProjectLabel(selectedCount),
      icon: <FolderPlusIcon className="h-5 w-5" />,
      onSelect: () => onToProject?.(false),
      disabled: !onToProject,
    },
    {
      key: 'new-project',
      label: newProjectLabel(selectedCount),
      icon: <PlusIcon className="h-5 w-5" />,
      onSelect: () => onToProject?.(true),
      disabled: !onToProject,
    },
  ])
  const remove = usable([
    {
      key: 'remove',
      shortcut: 'Delete',
      separated: true,
      label: t('Remove from project'),
      icon: <FolderMinusIcon className="h-5 w-5" />,
      onSelect: () => onRemove?.('project'),
      disabled: !onRemove,
    },
    // Without a server, there is no trash of Arciva. The timeline removes photos from the library.
    ...(canDo('trash')
      ? [
          {
            key: 'trash',
            label: t('Move to trash'),
            icon: <TrashIcon className="h-5 w-5" />,
            onSelect: () => onRemove?.('trash'),
            disabled: !onRemove,
          },
        ]
      : []),
  ])
  return { edits, info, organize, remove }
}
