import React from 'react'
import { MoreIcon, OverflowMenu } from './OverflowMenu'
import { t } from '../shared/i18n'

export type BarAction = {
  key: string
  label: string
  /** For the narrow buttons of the bar. */
  shortLabel?: string
  icon: React.ReactNode
  onSelect: () => void
  danger?: boolean
  /** In the menu “More”, because the bar has room for few buttons. */
  more?: boolean
}

const BUTTON =
  'flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-center text-[11px] font-semibold leading-tight disabled:opacity-40'

/** What can be done with the selected photos, or the open one, in place of the navigation. */
export default function ActionBar({
  actions,
  disabled,
  rail,
  label = t('Selected photos'),
  onPhoto = false,
  className = '',
}: {
  actions: BarAction[]
  disabled: boolean
  /** At the left edge of low screens. */
  rail: boolean
  label?: string
  /** In the dark frame of an open photo. */
  onPhoto?: boolean
  className?: string
}) {
  const pressed = onPhoto ? 'active:bg-white/15' : 'active:bg-surface-muted'
  const more = actions.filter((action) => action.more)
  const buttons = actions.filter((action) => !action.more)
  const button = ({ key, label, shortLabel, icon, onSelect, danger }: BarAction) => (
    <button
      key={key}
      type="button"
      onClick={onSelect}
      aria-label={label}
      disabled={disabled}
      className={`${BUTTON} ${pressed} ${
        onPhoto
          ? // Red is too dark here. The line keeps it apart from the others.
            danger && buttons.length > 1
            ? 'ml-1 rounded-l-none border-l border-white/25'
            : ''
          : danger
            ? 'text-danger'
            : 'text-text'
      }`}
    >
      {icon}
      <span>{shortLabel ?? label}</span>
    </button>
  )
  return (
    <div
      role="group"
      aria-label={label}
      className={`flex-shrink-0 ${onPhoto ? 'border-white/15' : 'border-border bg-surface'} ${
        rail ? 'overflow-y-auto border-r' : `border-t ${onPhoto ? '' : 'safe-bottom'}`
      } ${className}`}
    >
      <div className={rail ? 'flex w-16 flex-col gap-1 p-1' : 'mx-auto flex max-w-xl gap-1 p-1'}>
        {buttons.filter(({ danger }) => !danger).map(button)}
        {more.length ? (
          <OverflowMenu
            items={more}
            disabled={disabled}
            trigger={{
              className: `${BUTTON} ${pressed} ${onPhoto ? '' : 'text-text'}`,
              content: (
                <>
                  <MoreIcon className="h-5 w-5" aria-hidden="true" />
                  <span>{t('More')}</span>
                </>
              ),
            }}
          />
        ) : null}
        {buttons.filter(({ danger }) => danger).map(button)}
      </div>
    </div>
  )
}
