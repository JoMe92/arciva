import { useLayoutEffect, useRef } from 'react'

/**
 * For a panel at the side that closes to a narrow rail. The button that closed it is gone then,
 * so the focus goes to the one that opens it again.
 */
export function useRailFocus<T extends HTMLElement>(collapsed: boolean) {
  const panelRef = useRef<T>(null)
  useLayoutEffect(() => {
    const panel = panelRef.current
    if (
      !collapsed ||
      !panel?.querySelector('[data-panel="body"]')?.contains(document.activeElement)
    )
      return
    panel.querySelector<HTMLElement>('[data-panel="rail"] button')?.focus()
  }, [collapsed])
  return panelRef
}
