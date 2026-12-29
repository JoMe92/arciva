import React from 'react'
import { MoreIcon, OverflowMenu, type OverflowMenuItem } from './OverflowMenu'
import { t } from '../shared/i18n'

export type BarAction = {
  key: string
  label: string
  /** Full name of the direct button if it differs from the menu entry (MENU-3). */
  buttonLabel?: string
  /** For the narrow buttons of the bar. */
  shortLabel?: string
  icon: React.ReactNode
  onSelect: () => void
  danger?: boolean
  /** In the menu “More”, because the bar has room for few buttons. */
  more?: boolean
}

type BarMenu = Pick<BarAction, 'label' | 'shortLabel' | 'icon'> & { items: OverflowMenuItem[] }

/** So many fit beside each other with their words (SEL-7), including the menus. */
const MOST = 5
const BUTTON =
  'bar-word flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-center disabled:opacity-40'

/** What can be done with the selected photos, or the open one, in place of the navigation. */
export default function ActionBar({
  actions,
  menu,
  disabled,
  rail,
  label = t('Selected photos'),
  onPhoto = false,
  className = '',
}: {
  actions: BarAction[]
  /** One place for a choice such as which way to turn the photos. */
  menu?: BarMenu
  disabled: boolean
  /** At the left edge of low screens. */
  rail: boolean
  label?: string
  /** In the dark frame of an open photo. */
  onPhoto?: boolean
  className?: string
}) {
  const pressed = onPhoto ? 'active:bg-white/15' : 'active:bg-surface-muted'
  const danger = actions.filter((action) => action.danger && !action.more)
  const usual = actions.filter((action) => !action.danger && !action.more)
  const hasMore = actions.some((action) => action.more)
  // What has no room goes into the menu as well, which then takes a place itself.
  const menus = menu?.items.length ? [menu] : []
  const room = MOST - danger.length - menus.length
  const shown = usual.slice(0, usual.length + Number(hasMore) > room ? room - 1 : room)
  const buttons = [...shown, ...danger]
  const more = actions.filter((action) => !buttons.includes(action))
  if (more.length)
    menus.push({
      label: t('More actions'),
      shortLabel: t('More'),
      icon: <MoreIcon className="h-5 w-5" aria-hidden="true" />,
      items: more,
    })
  const button = ({
    key,
    label,
    buttonLabel = label,
    shortLabel,
    icon,
    onSelect,
    danger,
  }: BarAction) => (
    <button
      key={key}
      type="button"
      onClick={onSelect}
      aria-label={buttonLabel}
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
      <span>{shortLabel ?? buttonLabel}</span>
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
        {shown.map(button)}
        {menus.map(({ label, shortLabel, icon, items }) => (
          <OverflowMenu
            key={label}
            label={label}
            items={items}
            disabled={disabled}
            trigger={{
              className: `${BUTTON} ${pressed} ${onPhoto ? '' : 'text-text'}`,
              content: (
                <>
                  {icon}
                  <span>{shortLabel ?? label}</span>
                </>
              ),
            }}
          />
        ))}
        {danger.map(button)}
      </div>
    </div>
  )
}
