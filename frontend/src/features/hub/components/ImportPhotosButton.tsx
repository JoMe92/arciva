import { t } from '../../../shared/i18n'
import { ImportIcon } from '../../workspace/components/icons'

/** SCREEN-3. The destination stays in the name when only the icon fits. */
export default function ImportPhotosButton({
  destination,
  iconOnly,
  direct = false,
  onClick,
}: {
  destination: 'library' | 'project'
  iconOnly: boolean
  direct?: boolean
  onClick: () => void
}) {
  const name =
    destination === 'project'
      ? t('Import photos into this project')
      : t('Import photos into the library')
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={name}
      title={name}
      aria-haspopup={direct ? undefined : 'dialog'}
      aria-description={direct ? t('Choosing files starts the import.') : undefined}
      className={iconOnly ? 'icon-button' : 'btn btn--primary btn--compact'}
    >
      <ImportIcon className={iconOnly ? 'h-5 w-5' : 'h-4 w-4'} aria-hidden="true" />
      {iconOnly ? null : t('Import', undefined, 'do it')}
    </button>
  )
}
