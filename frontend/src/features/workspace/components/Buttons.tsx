import React from 'react'

export function RailDivider() {
  return <div className="h-px w-8 rounded-full bg-border" aria-hidden="true" />
}

export function InspectorRailButton({
  icon,
  label,
  onClick,
  ariaControls,
  ariaExpanded,
  isActive = false,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  ariaControls?: string
  ariaExpanded?: boolean
  isActive?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      aria-controls={ariaControls}
      aria-expanded={ariaExpanded}
      className={`icon-button ${isActive ? 'border-text bg-surface-muted' : 'icon-button--plain hover:bg-surface-hover'}`}
    >
      {icon}
    </button>
  )
}
