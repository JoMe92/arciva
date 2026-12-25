import React from 'react'
import SettingsIcon from '../shared/icons/SettingsIcon'
import { t } from '../shared/i18n'

type ProjectSettingsButtonProps = {
  onClick: () => void
  disabled?: boolean
  label?: string
  title?: string
  className?: string
}

/**
 * Small rounded icon button that launches the project settings dialog.
 * Reusing it keeps hover/focus/disabled states identical everywhere.
 */
const ProjectSettingsButton: React.FC<ProjectSettingsButtonProps> = ({
  onClick,
  disabled = false,
  label,
  title,
  className,
}) => {
  const fallbackLabel = t('Open application settings')
  const ariaLabel = label || fallbackLabel
  const buttonTitle = title || fallbackLabel
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel}
      title={buttonTitle}
      className={`icon-button ${className ?? ''}`}
    >
      <SettingsIcon className="h-5 w-5" aria-hidden="true" />
    </button>
  )
}

export default ProjectSettingsButton
