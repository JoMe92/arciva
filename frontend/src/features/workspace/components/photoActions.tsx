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
  FrameIcon,
  LabelIcon,
  MergeIcon,
  PanoramaIcon,
  PasteIcon,
  PrintIcon,
  StackIcon,
} from './icons'

/** What can be done with the open or the selected photos. Undefined: not at the moment. */
export type PhotoActions = {
  selectedCount: number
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
  onUpright?: () => void
  onChangeDate?: () => void
  onChangePlace?: () => void
  onChangeTexts?: () => void
  onChangeFilmData?: () => void
  /** Makes one photo out of the selected ones. */
  onMerge?: (kind: MergeKind) => void
  /** What can be done with stacks of the selected photos. */
  stack?: {
    onStack?: () => void
    onUnstack?: () => void
    onToggle?: () => void
    onPutOnTop?: () => void
    open: boolean
  }
  onRemove?: (target: 'project' | 'trash') => void
}

/** What cannot be done at the moment would only hide the rest. */
export const usable = (items: MenuItem[]) =>
  items.filter((item) => item.checked !== undefined || !item.disabled)

/** A group of its own in a longer menu. */
export const apart = (items: MenuItem[]) =>
  items.map((item, index) => (index ? item : { ...item, separated: true }))

/** Makes something out of the photos for others. */
export function shareItems({
  selectedCount,
  onOpenSocialExport,
  onCompose,
  onPrint,
  onShareGallery,
}: PhotoActions): MenuItem[] {
  return usable([
    ...(onOpenSocialExport
      ? [
          {
            key: 'canvas',
            label: 'Social media image',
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
            label: 'New collage, book or film…',
            icon: <CollageIcon className="h-5 w-5" />,
            onSelect: onCompose,
          },
        ]
      : []),
    {
      key: 'print',
      label: selectedCount > 1 ? `Print ${selectedCount} photos` : 'Print',
      icon: <PrintIcon className="h-5 w-5" aria-hidden="true" />,
      onSelect: () => onPrint?.(),
      disabled: !onPrint,
    },
    {
      key: 'share-gallery',
      label: selectedCount > 1 ? `Share gallery of ${selectedCount} photos` : 'Share gallery',
      icon: <LinkIcon className="h-5 w-5" />,
      onSelect: () => onShareGallery?.(),
      disabled: !onShareGallery,
    },
  ])
}

/** Changes the photos themselves. */
export function photoItems({
  selectedCount,
  onCopyEdits,
  onPasteEdits,
  onPasteChosen,
  onTurn,
  onUpright,
  onChangeDate,
  onChangePlace,
  onChangeTexts,
  onChangeFilmData,
  onMerge,
  stack,
  onRemove,
}: PhotoActions): MenuItem[] {
  return usable([
    {
      key: 'copy-edits',
      shortcut: 'C',
      label: 'Copy edits',
      icon: <CopyIcon className="h-5 w-5" />,
      onSelect: () => onCopyEdits?.(),
      disabled: !onCopyEdits,
    },
    {
      key: 'paste-edits',
      shortcut: 'V',
      label:
        onPasteEdits && selectedCount > 1
          ? `Paste edits to ${selectedCount} photos`
          : 'Paste edits',
      icon: <PasteIcon className="h-5 w-5" />,
      onSelect: () => onPasteEdits?.(),
      disabled: !onPasteEdits,
    },
    {
      key: 'paste-chosen',
      shortcut: 'Shift + V',
      label: 'Paste some edits…',
      icon: <PasteIcon className="h-5 w-5" />,
      onSelect: () => onPasteChosen?.(),
      disabled: !onPasteChosen,
    },
    ...([3, 1] as const).map((quarters) => ({
      key: `turn-${quarters}`,
      shortcut: quarters === 1 ? 'R' : 'Shift + R',
      separated: quarters === 3,
      label: quarters === 1 ? 'Turn right' : 'Turn left',
      icon: <TurnIcon left={quarters === 3} className="h-5 w-5" />,
      onSelect: () => onTurn?.(quarters),
      disabled: !onTurn,
    })),
    {
      key: 'upright',
      label: 'Turn upright',
      icon: <UprightIcon className="h-5 w-5" />,
      onSelect: () => onUpright?.(),
      disabled: !onUpright,
    },
    {
      key: 'date',
      label: 'Change capture date',
      icon: <CalendarIcon className="h-5 w-5" />,
      onSelect: () => onChangeDate?.(),
      disabled: !onChangeDate,
    },
    {
      key: 'place',
      label: 'Change place',
      icon: <MapIcon className="h-5 w-5" />,
      onSelect: () => onChangePlace?.(),
      disabled: !onChangePlace,
    },
    {
      key: 'texts',
      label: 'Title and keywords',
      icon: <LabelIcon className="h-5 w-5" />,
      onSelect: () => onChangeTexts?.(),
      disabled: !onChangeTexts,
    },
    {
      key: 'film-data',
      label: 'Film data',
      icon: <FilmIcon className="h-5 w-5" />,
      onSelect: () => onChangeFilmData?.(),
      disabled: !onChangeFilmData,
    },
    {
      key: 'merge-hdr',
      separated: true,
      label: 'Merge to HDR',
      icon: <MergeIcon className="h-5 w-5" />,
      onSelect: () => onMerge?.('hdr'),
      disabled: !onMerge,
    },
    {
      key: 'merge-panorama',
      label: 'Merge to panorama',
      icon: <PanoramaIcon className="h-5 w-5" />,
      onSelect: () => onMerge?.('panorama'),
      disabled: !onMerge,
    },
    {
      key: 'make-stack',
      shortcut: 'Ctrl + G',
      separated: true,
      label: `Stack ${selectedCount} photos`,
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onStack?.(),
      disabled: !stack?.onStack,
    },
    {
      key: 'open-stack',
      shortcut: 'Shift + S',
      separated: !stack?.onStack,
      label: stack?.open ? 'Close stack' : 'Open stack',
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onToggle?.(),
      disabled: !stack?.onToggle,
    },
    {
      key: 'stack-top',
      label: 'Put on top of the stack',
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onPutOnTop?.(),
      disabled: !stack?.onPutOnTop,
    },
    {
      key: 'unstack',
      shortcut: 'Ctrl + Shift + G',
      label: 'Dissolve stack',
      icon: <StackIcon className="h-5 w-5" />,
      onSelect: () => stack?.onUnstack?.(),
      disabled: !stack?.onUnstack,
    },
    {
      key: 'remove',
      shortcut: 'Delete',
      separated: true,
      label: 'Remove from project',
      icon: <FolderMinusIcon className="h-5 w-5" />,
      onSelect: () => onRemove?.('project'),
      disabled: !onRemove,
    },
    {
      key: 'trash',
      label: 'Move to trash',
      icon: <TrashIcon className="h-5 w-5" />,
      onSelect: () => onRemove?.('trash'),
      disabled: !onRemove,
    },
  ])
}
