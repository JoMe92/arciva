import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import MenuEntries, { handleMenuKey, menuEntries, type MenuItem } from './MenuEntries'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { t } from '../shared/i18n'

export type OverflowMenuItem = MenuItem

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

/**
 * One menu for header actions that do not fit into the bar. On a phone it is a sheet at the
 * bottom, like everything else that opens there, and in reach of the thumb.
 */
export function OverflowMenu({
  items,
  label = t('More actions'),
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
  const { compact } = useCompactLayout()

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
    menuEntries(menuRef.current)[0]?.focus()
    const handleResize = () => close(false)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [open, close])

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
            <div
              className={`fixed inset-0 z-[80] ${compact ? 'flex items-end justify-center bg-black/40' : ''}`}
              onClick={() => close()}
            >
              <div
                ref={menuRef}
                role="menu"
                aria-label={label}
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => handleMenuKey(event, menuRef.current, close)}
                className={`overflow-y-auto border border-border bg-surface p-1.5 text-text shadow-xl ${
                  compact
                    ? 'sheet-in safe-x max-h-[85dvh] w-full max-w-xl rounded-t-dialog'
                    : 'absolute rounded-card'
                }`}
                style={
                  compact
                    ? undefined
                    : {
                        ...position,
                        width: MENU_WIDTH,
                        maxHeight: `calc(100dvh - ${(position.top ?? position.bottom ?? 0) + MARGIN}px)`,
                      }
                }
              >
                {compact ? (
                  <p className="px-3 pb-1 pt-2 text-xs font-semibold text-text-muted">{label}</p>
                ) : null}
                <MenuEntries items={items} onChosen={close} />
                {compact ? <div className="safe-bottom" /> : null}
              </div>
            </div>,
            document.body
          )
        : null}
    </>
  )
}
