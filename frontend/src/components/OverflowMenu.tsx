import React, { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export type OverflowMenuItem = {
  key: string
  label: string
  icon?: React.ReactNode
  onSelect: () => void
  disabled?: boolean
  /** Starts a new group, set apart by a line. */
  separated?: boolean
  /** Renders the item as a toggle. */
  checked?: boolean
}

const MENU_WIDTH = 248
const MARGIN = 12

export function MoreIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <circle cx="12" cy="5" r="1.8" />
      <circle cx="12" cy="12" r="1.8" />
      <circle cx="12" cy="19" r="1.8" />
    </svg>
  )
}

/** One menu for header actions that do not fit into the bar. */
export function OverflowMenu({
  items,
  label = 'More actions',
  trigger,
  disabled,
}: {
  items: OverflowMenuItem[]
  label?: string
  /** A button with a text instead of the three dots. */
  trigger?: { content: React.ReactNode; className: string }
  disabled?: boolean
}) {
  const [position, setPosition] = useState<{
    top?: number
    bottom?: number
    left: number
  } | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const open = position !== null

  const close = useCallback((restoreFocus = true) => {
    setPosition(null)
    if (restoreFocus) buttonRef.current?.focus()
  }, [])

  const toggle = () => {
    if (open) {
      close()
      return
    }
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const maxLeft = window.innerWidth - MENU_WIDTH - MARGIN
    // From a bar at the bottom, there is only room above.
    const below = rect.top < window.innerHeight / 2
    setPosition({
      ...(below ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }),
      left: Math.max(MARGIN, Math.min(rect.right - MENU_WIDTH, maxLeft)),
    })
  }

  useEffect(() => {
    if (!open) return
    menuRef.current?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
    const handleResize = () => close(false)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [open, close])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation()
      close()
      return
    }
    if (event.key === 'Tab') {
      close()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []
    )
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    buttons[(index + step + buttons.length) % buttons.length]?.focus()
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        className={trigger?.className ?? 'icon-button'}
      >
        {trigger?.content ?? <MoreIcon className="h-5 w-5" aria-hidden="true" />}
      </button>
      {position
        ? createPortal(
            <div className="fixed inset-0 z-[80]" onClick={() => close()}>
              <div
                ref={menuRef}
                role="menu"
                aria-label={label}
                onClick={(event) => event.stopPropagation()}
                onKeyDown={handleKeyDown}
                className="absolute overflow-y-auto rounded-2xl border border-[var(--border,#E1D3B9)] bg-[var(--surface,#FFFFFF)] p-1.5 text-[var(--text,#1F1E1B)] shadow-xl"
                style={{
                  ...position,
                  width: MENU_WIDTH,
                  maxHeight: `calc(100dvh - ${(position.top ?? position.bottom ?? 0) + MARGIN}px)`,
                }}
              >
                {items.map((item, index) => (
                  <Fragment key={item.key}>
                    {item.separated && index ? (
                      <hr className="mx-3 my-1.5 border-[var(--border,#E1D3B9)]" />
                    ) : null}
                    <button
                      type="button"
                      role={item.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
                      aria-checked={item.checked}
                      disabled={item.disabled}
                      onClick={() => {
                        close()
                        item.onSelect()
                      }}
                      className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium hover:bg-[var(--surface-hover,#F4EBDD)] focus-visible:bg-[var(--surface-hover,#F4EBDD)] focus-visible:outline-none disabled:opacity-45"
                    >
                      {item.icon ? (
                        <span
                          className="inline-flex h-5 w-5 flex-shrink-0 items-center justify-center text-[var(--text-muted,#6B645B)]"
                          aria-hidden="true"
                        >
                          {item.icon}
                        </span>
                      ) : null}
                      <span className="flex-1">{item.label}</span>
                      {item.checked !== undefined ? (
                        <span
                          aria-hidden="true"
                          className={`relative h-5 w-9 rounded-full transition-colors ${item.checked ? 'bg-[var(--primary,#A56A4A)]' : 'bg-[var(--border-strong,#C8BFAF)]'}`}
                        >
                          <span
                            className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left] ${item.checked ? 'left-[18px]' : 'left-0.5'}`}
                          />
                        </span>
                      ) : null}
                    </button>
                  </Fragment>
                ))}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
