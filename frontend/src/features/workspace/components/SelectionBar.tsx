import ActionBar from '../../../components/ActionBar'
import { ExportIcon, FolderMinusIcon } from './icons'
import { SlidersIcon } from './MobileComponents'
import { apart, photoItems, shareItems, type PhotoActions } from './photoActions'
import { t } from '../../../shared/i18n'

/** What a phone offers for the selected photos of a project. */
export default function SelectionBar({
  photoActions,
  rail,
  onEdit,
  onExport,
}: {
  photoActions: PhotoActions
  rail: boolean
  onEdit: () => void
  onExport: () => void
}) {
  const { selectedCount, onRemove } = photoActions
  // Removing has its own button.
  const more = [...shareItems(photoActions), ...apart(photoItems(photoActions))].filter(
    ({ key }) => key !== 'remove'
  )
  return (
    <ActionBar
      rail={rail}
      disabled={!selectedCount}
      actions={[
        {
          key: 'edit',
          label: t('Edit'),
          icon: <SlidersIcon className="h-5 w-5" aria-hidden="true" />,
          onSelect: onEdit,
        },
        {
          key: 'export',
          label: t('Export'),
          icon: <ExportIcon className="h-5 w-5" aria-hidden="true" />,
          onSelect: onExport,
        },
        ...more.map((item) => ({ ...item, icon: item.icon, more: true })),
        // The server does this, which does not have all of the photos.
        ...(onRemove || !selectedCount
          ? [
              {
                key: 'remove',
                label: t('Remove from project'),
                shortLabel: t('Remove'),
                icon: <FolderMinusIcon className="h-5 w-5" />,
                onSelect: () => onRemove?.('project'),
                danger: true,
              },
            ]
          : []),
      ]}
    />
  )
}
