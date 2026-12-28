import { Children, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRightIcon } from '../features/workspace/components/icons'
import { OverflowMenu, type OverflowMenuItem } from './OverflowMenu'
import { t } from '../shared/i18n'

export type RowAction = {
  key: string
  label: string
  /** For a single action, when the label alone does not say what it is for. */
  ariaLabel?: string
  icon?: ReactNode
  /** Deletes or ends something. In a menu it is the last entry. */
  danger?: boolean
  disabled?: boolean
  onSelect: () => void
}

/** Rows in one box, with a line between them. Without rows, it says so. */
export default function List({
  label,
  empty,
  scrolls = false,
  bare = false,
  children,
}: {
  label?: string
  /** The sentence of a list without rows. */
  empty?: string
  /** For a list that can be long: it scrolls in its box. */
  scrolls?: boolean
  /** Inside a box, such as `Disclosure`: there is no card in a card. */
  bare?: boolean
  children?: ReactNode
}) {
  const box = bare ? '[&>li]:px-0' : 'rounded-card border border-border bg-surface'
  if (!Children.toArray(children).length)
    return empty ? (
      <p className={`${box} ${bare ? '' : 'px-4 py-3'} text-body text-text-muted`}>{empty}</p>
    ) : null
  return (
    <ul
      aria-label={label}
      className={`${box} divide-y divide-border ${scrolls ? 'max-h-80 overflow-y-auto' : ''}`}
    >
      {children}
    </ul>
  )
}

/** A row with something else than a title, such as a switch. */
export function ListItem({ children }: { children: ReactNode }) {
  return <li className="px-4">{children}</li>
}

/** The part of a row that is tapped as a whole. Its corners follow those of the box. */
const PRESSED =
  'flex min-h-control min-w-0 flex-1 items-center gap-3 px-4 py-2 text-left -outline-offset-2 hover:bg-surface-hover disabled:opacity-60 disabled:hover:bg-transparent in-[li:first-child]:rounded-t-card in-[li:last-child]:rounded-b-card'

/**
 * One thing of a list. One action is a quiet button at the right end; more
 * than one are a menu there, so that every row looks the same.
 */
export function ListRow({
  title,
  name,
  badges,
  detail,
  media,
  to,
  onOpen,
  choice,
  disabled = false,
  current = false,
  actions = [],
  children,
}: {
  title: ReactNode
  /** What the menu is for, if the title is not a text. */
  name?: string
  /** `.badge` elements beside the title. */
  badges?: ReactNode
  /** The second line. */
  detail?: ReactNode
  /** A small picture before the title. */
  media?: ReactNode
  /** The page that the row leads to. Give a row only one of `to`, `onOpen` and `choice`. */
  to?: string
  /** What a tap on the row does, for example choose this project and go on. */
  onOpen?: () => void
  /** A radio button before the title, if one of the rows is chosen. The row is its label. */
  choice?: ReactNode
  /** For `onOpen`. The second line says why. */
  disabled?: boolean
  /** For `onOpen`: what is shown beside or behind the list already. */
  current?: boolean
  actions?: RowAction[]
  /** What belongs to this row for a moment, such as a form. */
  children?: ReactNode
}) {
  const [only] = actions
  // Deleting is the last entry of a menu, in a group of its own.
  const items: OverflowMenuItem[] = [...actions]
    .sort((one, other) => Number(one.danger ?? false) - Number(other.danger ?? false))
    .map(({ key, label, icon, disabled, danger, onSelect }) => ({
      key,
      label,
      icon,
      disabled,
      separated: danger,
      onSelect,
    }))
  const text = (
    <>
      {choice}
      {media}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body font-semibold">
          <span className="min-w-0 break-words">{title}</span>
          {badges}
        </span>
        {detail ? (
          <span className="block break-words text-caption text-text-muted">{detail}</span>
        ) : null}
      </span>
      {to || onOpen ? (
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
      ) : null}
    </>
  )
  const pressed = Boolean(to || onOpen || choice)
  return (
    <li className={pressed ? '' : 'px-4 py-2'}>
      <div
        className={`flex min-h-control items-center gap-3 ${pressed && actions.length ? 'pr-2' : ''}`}
      >
        {to ? (
          <Link to={to} className={PRESSED}>
            {text}
          </Link>
        ) : onOpen ? (
          <button
            type="button"
            onClick={onOpen}
            disabled={disabled}
            aria-current={current || undefined}
            className={`${PRESSED} aria-[current=true]:bg-surface-muted`}
          >
            {text}
          </button>
        ) : choice ? (
          <label className={`${PRESSED} cursor-pointer`}>{text}</label>
        ) : (
          text
        )}
        {actions.length === 1 ? (
          <button
            type="button"
            disabled={only.disabled}
            onClick={only.onSelect}
            aria-label={only.ariaLabel}
            className={`btn btn--compact shrink-0 ${only.danger ? 'btn--danger-plain' : 'btn--plain'}`}
          >
            {only.label}
          </button>
        ) : actions.length ? (
          <OverflowMenu
            label={t('Actions for {name}', {
              name: name ?? (typeof title === 'string' ? title : ''),
            })}
            items={items}
          />
        ) : null}
      </div>
      {children ? <div className={`pb-2 pt-1 ${pressed ? 'px-4' : ''}`}>{children}</div> : null}
    </li>
  )
}
