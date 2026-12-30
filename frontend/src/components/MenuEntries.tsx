import React, { Fragment } from 'react'
import { ariaKeys, keyLabel } from '../shared/keyboard'

export type MenuItem = {
  key: string
  label: string
  icon?: React.ReactNode
  onSelect: () => void
  disabled?: boolean
  /** Remove or delete. These commands form the last group in every menu. */
  danger?: boolean
  /** Starts a new group, set apart by a line. */
  separated?: boolean
  /** Renders the item as a toggle. */
  checked?: boolean
  /** The key that does the same, such as `Shift + V`. Only if it works at this moment. */
  shortcut?: string
  /** A second line in small letters, such as the account that "Log out" ends. */
  hint?: string
}

/** If the first command in a group is unavailable, the next one starts the group. */
export function usableMenuItems(items: MenuItem[]): MenuItem[] {
  const usable: MenuItem[] = []
  const last: MenuItem[] = []
  let separated = false
  for (const item of items) {
    if (item.separated) separated = true
    if (item.disabled) continue
    if (item.danger) {
      last.push({ ...item, separated: !last.length })
      continue
    }
    usable.push(separated && !item.separated ? { ...item, separated: true } : item)
    separated = false
  }
  return [...usable, ...last]
}

const ENTRIES =
  'button:is([role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]):not(:disabled)'

/** Entries of a menu, and the entries of `[data-menu-row]`, which lie side by side. */
export const menuEntries = (menu: HTMLElement | null) =>
  Array.from(menu?.querySelectorAll<HTMLButtonElement>(ENTRIES) ?? [])

/** The keys of a menu. None of them reaches the page below, which has shortcuts as well. */
export function handleMenuKey(
  event: React.KeyboardEvent,
  menu: HTMLElement | null,
  close: () => void
) {
  event.stopPropagation()
  if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
    event.preventDefault()
    return
  }
  if (event.key === 'Escape' || event.key === 'Tab') {
    // The browser would go on from the entry, which is about to disappear.
    event.preventDefault()
    close()
    return
  }
  const all = menuEntries(menu)
  const current = document.activeElement as HTMLButtonElement
  const row = current?.closest('[data-menu-row]')
  const focus = (entry: HTMLButtonElement | undefined) => {
    event.preventDefault()
    entry?.focus()
  }
  if (event.key === 'Home') return focus(all[0])
  if (event.key === 'End') return focus(all.at(-1))
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    // A row counts as one line.
    const lines = all.filter((entry) => {
      const own = entry.closest('[data-menu-row]')
      return !own || (own === row ? entry === current : own.querySelector(ENTRIES) === entry)
    })
    const index = lines.indexOf(current)
    if (event.key === 'ArrowDown') return focus(lines[(index + 1) % lines.length])
    return focus(lines[(Math.max(index, 0) - 1 + lines.length) % lines.length])
  }
  if (row && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    const inside = all.filter((entry) => row.contains(entry))
    const step = event.key === 'ArrowRight' ? 1 : -1
    return focus(inside[(inside.indexOf(current) + step + inside.length) % inside.length])
  }
  if (event.key.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey) {
    // The first letter goes to the next entry that begins with it.
    const from = all.indexOf(current) + 1
    const letter = event.key.toLowerCase()
    const next = [...all.slice(from), ...all.slice(0, from)].find((entry) =>
      (entry.dataset.menuLabel ?? entry.getAttribute('aria-label'))
        ?.toLowerCase()
        .startsWith(letter)
    )
    if (next) focus(next)
  }
}

export default function MenuEntries({
  items,
  onChosen,
  dense,
}: {
  items: MenuItem[]
  /** Closes the menu before the entry does its work. */
  onChosen: () => void
  /** Lower, for a mouse. Fingers still get 44 px. */
  dense?: boolean
}) {
  // Names stay below each other, also beside an entry without an icon.
  const icons = items.some((item) => item.icon)
  return items.map((item, index) => (
    <Fragment key={item.key}>
      {item.separated && index ? (
        <hr className={`mx-3 border-border ${dense ? 'my-1' : 'my-1.5'}`} />
      ) : null}
      <button
        type="button"
        role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
        aria-checked={item.checked}
        aria-keyshortcuts={item.shortcut && ariaKeys(item.shortcut)}
        aria-description={item.hint}
        data-menu-label={item.label}
        onClick={() => {
          onChosen()
          item.onSelect()
        }}
        className={`menu-item ${dense ? 'menu-item--dense' : ''} ${item.danger ? 'menu-item--danger' : ''}`}
      >
        {icons ? (
          <span className="menu-item__icon" aria-hidden="true">
            {item.icon}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 wrap-anywhere">
          {item.label}
          {item.hint ? (
            <span aria-hidden="true" className="block text-caption font-normal text-text-muted">
              {item.hint}
            </span>
          ) : null}
        </span>
        {item.shortcut ? (
          <span
            aria-hidden="true"
            className="shrink-0 text-caption font-normal text-text-muted pointer-coarse:hidden"
          >
            {keyLabel(item.shortcut)}
          </span>
        ) : null}
        {item.checked !== undefined ? (
          <span aria-hidden="true" className={`switch ${item.checked ? 'switch--on' : ''}`} />
        ) : null}
      </button>
    </Fragment>
  ))
}
