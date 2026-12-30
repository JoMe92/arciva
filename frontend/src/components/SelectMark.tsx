import React from 'react'
import { CheckIcon } from '../features/workspace/components/icons'
import { t } from '../shared/i18n'

/** The circle on a photo that says whether it is selected. */
export function SelectMark({ selected }: { selected: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 border-white shadow ${
        selected ? 'bg-primary text-primary-contrast' : 'bg-black/25'
      }`}
    >
      {selected ? <CheckIcon className="h-4 w-4" /> : null}
    </span>
  )
}

/**
 * The same circle as a button, for photos that do something else when they are clicked.
 * The parent has the classes `group` and `relative`.
 */
export function SelectButton({
  name,
  selected,
  row = false,
  alwaysVisible = false,
  onClick,
}: {
  name: string
  selected: boolean
  /** At the end of a row of a list, instead of the corner of a photo. */
  row?: boolean
  /** Where there is no separate Select button, show how to add a photo before hover. */
  alwaysVisible?: boolean
  onClick: (event: React.MouseEvent) => void
}) {
  return (
    <button
      type="button"
      // The keys of the grid select as well, and the way through it stays short.
      tabIndex={-1}
      aria-label={t('Select {name}', { name })}
      title={t('Select {name}', { name })}
      aria-pressed={selected}
      onClick={onClick}
      className={`absolute right-0 top-0 flex min-w-control justify-end transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100 ${
        row ? 'h-full items-center px-3' : 'h-control items-start p-1.5'
      } ${selected || alwaysVisible ? '' : 'opacity-0'}`}
    >
      <SelectMark selected={selected} />
    </button>
  )
}
