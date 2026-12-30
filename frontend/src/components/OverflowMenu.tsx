import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import MenuEntries, {
  handleMenuKey,
  menuEntries,
  usableMenuItems,
  type MenuItem,
} from './MenuEntries'
import { menuPlace } from './menuPlace'
import Tabs, { type Tab } from './Tabs'
import { useCompactLayout } from '../shared/hooks/useCompactLayout'
import { t } from '../shared/i18n'

export type OverflowMenuItem = MenuItem
type MenuTab = Tab<string> & { items: MenuItem[] }
type MenuContent = { items: MenuItem[]; tabs?: never } | { tabs: MenuTab[]; items?: never }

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
  items: choices,
  tabs: groups,
  label = t('More actions'),
  trigger,
  disabled,
}: MenuContent & {
  label?: string
  /** Unframed dots in a row or tile, or a named command in a bar. */
  trigger?: 'plain' | { content: React.ReactNode; className: string }
  disabled?: boolean
}) {
  const [position, setPosition] = useState<{
    top?: number
    bottom?: number
    left: number
  } | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const menuId = useId()
  const last = useRef(false)
  const wasOpen = useRef(false)
  const tabs = groups
    ?.map((tab) => ({ ...tab, items: usableMenuItems(tab.items) }))
    .filter((tab) => tab.items.length)
  const items = choices ? usableMenuItems(choices) : (tabs?.[0]?.items ?? [])
  const custom = typeof trigger === 'object' ? trigger : undefined
  const empty = !items.length
  const open = position !== null
  const { compact } = useCompactLayout()

  const close = useCallback((restoreFocus = true) => {
    setPosition(null)
    if (restoreFocus) buttonRef.current?.focus()
  }, [])

  const toggle = (startAtEnd = false) => {
    if (disabled || empty) return
    if (open) {
      close()
      return
    }
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect) return
    const maxLeft = window.innerWidth - MENU_WIDTH - MARGIN
    // From a bar at the bottom, there is only room above.
    const below = rect.top < window.innerHeight / 2
    last.current = startAtEnd
    setPosition({
      ...(below ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }),
      left: Math.max(MARGIN, Math.min(rect.right - MENU_WIDTH, maxLeft)),
    })
  }

  useEffect(() => {
    if (!open) return
    menuEntries(menuRef.current)
      .at(last.current ? -1 : 0)
      ?.focus()
    const handleResize = () => close(false)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [open, close])

  // An update can remove the focused command, or even the last command.
  if (open && (disabled || empty)) setPosition(null)
  useEffect(() => {
    if (document.activeElement === document.body) {
      if (open) menuEntries(menuRef.current)[0]?.focus()
      else if (wasOpen.current && empty) buttonRef.current?.focus()
    }
    wasOpen.current = open
  })

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => toggle()}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
          event.preventDefault()
          event.stopPropagation()
          toggle(event.key === 'ArrowUp')
        }}
        disabled={disabled}
        aria-disabled={empty || undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={label}
        className={
          custom?.className ??
          (trigger === 'plain' ? 'icon-button icon-button--plain' : 'icon-button')
        }
      >
        {custom?.content ?? <MoreIcon className="h-5 w-5" aria-hidden="true" />}
      </button>
      {position
        ? createPortal(
            <div
              className={`fixed inset-0 z-(--layer-menu) ${compact ? 'flex items-end justify-center bg-(--backdrop)' : ''}`}
              onClick={(event) => {
                event.stopPropagation()
                close()
              }}
              onContextMenu={(event) => {
                // A portal still bubbles to the tile and its own menu.
                event.stopPropagation()
                menuPlace(event)
              }}
            >
              {tabs && tabs.length > 1 ? (
                <MenuSheet
                  tabs={tabs}
                  label={label}
                  menuId={menuId}
                  menuRef={menuRef}
                  close={close}
                />
              ) : (
                <div
                  ref={menuRef}
                  id={menuId}
                  role="menu"
                  aria-label={label}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => handleMenuKey(event, menuRef.current, close)}
                  className={`menu ${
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
                    <p className="wrap-anywhere px-3 pb-1 pt-2 text-caption font-semibold text-text-muted">
                      {label}
                    </p>
                  ) : null}
                  <MenuEntries items={items} onChosen={close} />
                  {compact ? <div className="safe-bottom" /> : null}
                </div>
              )}
            </div>,
            document.body
          )
        : null}
    </>
  )
}

/** One flat menu at a time. The tabs stay in reach when the entries scroll. */
function MenuSheet({
  tabs,
  label,
  menuId,
  menuRef,
  close,
}: {
  tabs: MenuTab[]
  label: string
  menuId: string
  menuRef: React.RefObject<HTMLDivElement | null>
  close: () => void
}) {
  const [selected, setSelected] = useState(tabs[0].value)
  const tab = tabs.find(({ value }) => value === selected) ?? tabs[0]
  const panelId = useId()
  const focusTab = (value: string) => document.getElementById(`tab-${value}`)?.focus()

  return (
    <div
      className="sheet-in safe-x flex h-[85dvh] w-full max-w-xl flex-col rounded-t-dialog border border-border bg-surface p-1.5 text-text shadow-xl"
      onClick={(event) => event.stopPropagation()}
    >
      <div
        className="shrink-0 [&_.tab]:min-h-control"
        onKeyDown={(event) => {
          event.stopPropagation()
          if (event.key === 'Escape' || (event.key === 'Tab' && event.shiftKey)) {
            event.preventDefault()
            close()
          } else if (['Tab', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
            event.preventDefault()
            menuEntries(menuRef.current)
              .at(event.key === 'ArrowUp' ? -1 : 0)
              ?.focus()
          }
        }}
      >
        <p className="wrap-anywhere px-3 pb-1 pt-2 text-caption font-semibold text-text-muted">
          {label}
        </p>
        <Tabs
          label={label}
          tabs={tabs}
          value={tab.value}
          panelId={panelId}
          onChange={(value) => {
            setSelected(value)
            // A click normally leaves the tab. Here the keys still belong to the sheet.
            focusTab(value)
          }}
        />
      </div>
      <div
        key={tab.value}
        id={panelId}
        role="tabpanel"
        aria-labelledby={`tab-${tab.value}`}
        className="min-h-0 overflow-y-auto"
      >
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={tab.label}
          onKeyDown={(event) => {
            if (event.key === 'Tab' && event.shiftKey) {
              event.preventDefault()
              event.stopPropagation()
              focusTab(tab.value)
            } else handleMenuKey(event, menuRef.current, close)
          }}
        >
          <MenuEntries items={tab.items} onChosen={close} />
        </div>
        <div className="safe-bottom" />
      </div>
    </div>
  )
}
