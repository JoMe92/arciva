import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import MenuEntries, { handleMenuKey, menuEntries, type MenuItem } from './MenuEntries'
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
  items,
  tabs,
  label = t('More actions'),
  trigger,
  disabled,
}: MenuContent & {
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
              className={`fixed inset-0 z-(--layer-menu) ${compact ? 'flex items-end justify-center bg-black/40' : ''}`}
              onClick={() => close()}
            >
              {tabs && tabs.length > 1 ? (
                <MenuSheet tabs={tabs} label={label} menuRef={menuRef} close={close} />
              ) : (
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
                  <MenuEntries items={items ?? tabs?.[0]?.items ?? []} onChosen={close} />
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
  menuRef,
  close,
}: {
  tabs: MenuTab[]
  label: string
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
        <p className="px-3 pb-1 pt-2 text-xs font-semibold text-text-muted">{label}</p>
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
