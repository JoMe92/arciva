import React, { useEffect, useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import MenuEntries, {
  handleMenuKey,
  menuEntries,
  usableMenuItems,
  type MenuItem,
} from './MenuEntries'
import { menuPlace, type MenuPlace } from './menuPlace'

const MARGIN = 8

/**
 * The menu of a right-click. Everything in it is also somewhere else on the page, because
 * nobody sees that it is there.
 */
export default function ContextMenu({
  place,
  label,
  title,
  top,
  items: choices,
  onClose,
}: {
  place: MenuPlace
  /** For screen readers. */
  label: string
  /** What the entries are about, such as "3 photos". */
  title?: string
  /** Above the entries, for example the stars. */
  top?: React.ReactNode
  items: MenuItem[]
  onClose: () => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  const items = usableMenuItems(choices)
  const empty = !top && !items.length

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!menu) return
    const { offsetWidth: width, offsetHeight: height } = menu
    // To the other side of the pointer if there is no room, like the menus of a computer.
    const fit = (at: number, size: number, room: number) =>
      Math.max(MARGIN, at + size + MARGIN <= room ? at : Math.min(at - size, room - size - MARGIN))
    menu.style.left = `${fit(place.x, width, window.innerWidth)}px`
    menu.style.top = `${fit(place.y, height, window.innerHeight)}px`
  })

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const menu = menuRef.current
    // With a mouse, no entry looks chosen before the arrow keys are used.
    const first = place.keyboard ? (menuEntries(menu)[0] ?? menu) : menu
    first?.focus({ preventScroll: true })
    return () => {
      // An entry may have opened a dialog, which has the focus now.
      const inside = !document.activeElement || document.activeElement === document.body
      if (inside || menu?.contains(document.activeElement)) before?.focus({ preventScroll: true })
    }
  }, [place, empty])

  useEffect(() => {
    if (empty) onClose()
    else if (document.activeElement === document.body) menuEntries(menuRef.current)[0]?.focus()
  })

  useEffect(() => {
    window.addEventListener('resize', onClose)
    window.addEventListener('blur', onClose)
    return () => {
      window.removeEventListener('resize', onClose)
      window.removeEventListener('blur', onClose)
    }
  }, [onClose])

  if (empty) return null
  return createPortal(
    <div
      className="fixed inset-0 z-(--layer-menu)"
      // The menu belongs to a page that listens to these events as well.
      onClick={(event) => {
        event.stopPropagation()
        onClose()
      }}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.stopPropagation()
        if (!menuPlace(event) || menuRef.current?.contains(event.target as Node)) return
        const { clientX, clientY } = event
        onClose()
        // The next right-click is for what lies below, once this menu is gone.
        window.setTimeout(() => {
          document.elementFromPoint(clientX, clientY)?.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              button: 2,
              clientX,
              clientY,
            })
          )
        })
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        aria-label={label}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => handleMenuKey(event, menuRef.current, onClose)}
        className="absolute max-h-[calc(100dvh-16px)] w-max min-w-[min(14rem,calc(100vw-16px))] max-w-[min(20rem,calc(100vw-16px))] menu rounded-card outline-none"
      >
        {title ? (
          <p className="truncate px-3 pb-1 pt-1.5 text-caption font-semibold text-text-muted">
            {title}
          </p>
        ) : null}
        {top}
        {top && items.length ? <hr className="mx-3 my-1 border-border" /> : null}
        <MenuEntries items={items} onChosen={onClose} dense />
      </div>
    </div>,
    document.body
  )
}
