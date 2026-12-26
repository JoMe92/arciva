import React, { Fragment } from 'react'
import { keyLabel } from '../shared/keyboard'

export type MenuItem = {
  key: string
  label: string
  icon?: React.ReactNode
  onSelect: () => void
  disabled?: boolean
  /** Starts a new group, set apart by a line. */
  separated?: boolean
  /** Renders the item as a toggle. */
  checked?: boolean
  /** The key that does the same, such as `Shift + V`. Only if it works at this moment. */
  shortcut?: string
  /** A second line in small letters, such as the account that "Log out" ends. */
  hint?: string
}

const ENTRIES = 'button:not(:disabled)'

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
      entry.dataset.menuLabel?.toLowerCase().startsWith(letter)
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
        aria-keyshortcuts={item.shortcut?.replace(/ /g, '').replace('Ctrl', 'Control')}
        aria-description={item.hint}
        data-menu-label={item.label}
        disabled={item.disabled}
        onClick={() => {
          onChosen()
          item.onSelect()
        }}
        className={`flex w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium hover:bg-[var(--surface-hover,#F4EBDD)] focus-visible:bg-[var(--surface-hover,#F4EBDD)] focus-visible:outline-none disabled:opacity-45 ${dense ? 'min-h-8 pointer-coarse:min-h-11' : 'min-h-11'}`}
      >
        {icons ? (
          <span
            className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center text-[var(--text-muted,#6B645B)]"
            aria-hidden="true"
          >
            {item.icon}
          </span>
        ) : null}
        <span className="min-w-0 flex-1 break-words">
          {item.label}
          {item.hint ? (
            <span
              aria-hidden="true"
              className="block truncate text-caption font-normal text-text-muted"
            >
              {item.hint}
            </span>
          ) : null}
        </span>
        {item.shortcut ? (
          <span
            aria-hidden="true"
            className="flex-shrink-0 text-xs font-normal text-text-muted pointer-coarse:hidden"
          >
            {keyLabel(item.shortcut)}
          </span>
        ) : null}
        {item.checked !== undefined ? (
          <span
            aria-hidden="true"
            className={`relative h-5 w-9 flex-shrink-0 rounded-full transition-colors ${item.checked ? 'bg-[var(--primary,#A56A4A)]' : 'bg-[var(--border-strong,#C8BFAF)]'}`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${item.checked ? 'left-[18px]' : 'left-0.5'}`}
            />
          </span>
        ) : null}
      </button>
    </Fragment>
  ))
}
