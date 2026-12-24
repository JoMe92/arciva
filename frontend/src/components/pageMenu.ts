import { useEffect, useRef } from 'react'
import type { MenuItem } from './MenuEntries'

let shown: (() => MenuItem[]) | null = null

/** What the open page offers in the menu of a right-click beside its content. */
export const pageMenuItems = () => shown?.() ?? []

/** Null while the component is only a part of another page. */
export function usePageMenu(items: MenuItem[] | null) {
  const latest = useRef(items)
  useEffect(() => {
    latest.current = items
  })
  const own = items !== null
  useEffect(() => {
    if (!own) return
    const get = () => latest.current ?? []
    shown = get
    return () => {
      if (shown === get) shown = null
    }
  }, [own])
}
