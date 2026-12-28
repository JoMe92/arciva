import type { ReactNode } from 'react'
import { ChevronRightIcon } from '../features/workspace/components/icons'

export type ListedAction = {
  key: string
  icon: ReactNode
  /** A small picture of what it does, instead of the icon. */
  picture?: ReactNode
  title: string
  /** What it leads to, in a few words. */
  hint?: string
  disabled?: boolean
  /** A menu for what is listed, after its button. */
  beside?: ReactNode
  /** Takes the place of the button, such as a field for its name. */
  instead?: ReactNode
}

/** Ways to go on that need an explanation. Each opens something at once, nothing is chosen. */
export default function ActionList({
  label,
  actions,
  tiles = false,
  onSelect,
}: {
  label: string
  actions: ListedAction[]
  /** Side by side, if there are more than five. */
  tiles?: boolean
  onSelect: (key: string) => void
}) {
  return (
    <ul aria-label={label} className={`action-list ${tiles ? 'action-list--tiles' : ''}`}>
      {actions.map(({ key, icon, picture, title, hint, disabled, beside, instead }) => (
        <li key={key}>
          {instead ?? (
            <button
              type="button"
              className="action-row"
              disabled={disabled}
              onClick={() => onSelect(key)}
            >
              <span
                className={picture ? 'action-row__picture' : 'action-row__icon'}
                aria-hidden="true"
              >
                {picture ?? icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold">{title}</span>
                {hint ? <span className="block text-caption text-text-muted">{hint}</span> : null}
              </span>
              {tiles ? null : (
                <ChevronRightIcon
                  className="h-4 w-4 flex-shrink-0 text-text-muted"
                  aria-hidden="true"
                />
              )}
            </button>
          )}
          {instead ? null : beside}
        </li>
      ))}
    </ul>
  )
}
