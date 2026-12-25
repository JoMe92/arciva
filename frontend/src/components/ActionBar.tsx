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
  'flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-center text-[11px] font-semibold leading-tight active:bg-[var(--sand-100,#F3EBDD)] disabled:opacity-40'

/** What can be done with the selected photos, in place of the navigation. */
export default function ActionBar({
  actions,
  disabled,
  rail,
  className = '',
}: {
  actions: BarAction[]
  disabled: boolean
  /** At the left edge of low screens. */
  rail: boolean
  className?: string
}) {
  const more = actions.filter((action) => action.more)
  const buttons = actions.filter((action) => !action.more)
  const button = ({ key, label, shortLabel, icon, onSelect, danger }: BarAction) => (
    <button
      key={key}
      type="button"
      onClick={onSelect}
      aria-label={label}
      disabled={disabled}
      className={`${BUTTON} ${
        danger ? 'text-[var(--danger,#C73A37)]' : 'text-[var(--text,#1F1E1B)]'
      }`}
    >
      {icon}
      <span>{shortLabel ?? label}</span>
    </button>
  )
  return (
    <div
      role="group"
      aria-label={t('Selected photos')}
      className={`flex-shrink-0 border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] ${
        rail ? 'overflow-y-auto border-r' : 'safe-bottom border-t'
      } ${className}`}
    >
      <div className={rail ? 'flex w-16 flex-col gap-1 p-1' : 'mx-auto flex max-w-xl gap-1 p-1'}>
        {buttons.filter(({ danger }) => !danger).map(button)}
        {more.length ? (
          <OverflowMenu
            items={more}
            disabled={disabled}
            trigger={{
              className: `${BUTTON} text-[var(--text,#1F1E1B)]`,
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
