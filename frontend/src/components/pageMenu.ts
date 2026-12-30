import { useEffect, useRef } from 'react'
import type { ShortcutOptions } from '../shared/shortcuts'
import type { MenuItem } from './MenuEntries'

type Page = { items: MenuItem[] | null; shortcuts?: ShortcutOptions }
let shown: (() => Page) | null = null

/** What the open page offers in the menu of a right-click beside its content. */
export const pageMenuItems = () => shown?.().items ?? []

/** Some keys depend on the open photo as well as the page. */
export const pageShortcuts = () => shown?.().shortcuts

/** Null while the component is only a part of another page. */
export function usePageMenu(items: MenuItem[] | null, shortcuts?: ShortcutOptions) {
  const latest = useRef({ items, shortcuts })
  useEffect(() => {
    latest.current = { items, shortcuts }
  })
  const own = items !== null
  useEffect(() => {
    if (!own) return
    const get = () => latest.current
    shown = get
    return () => {
      if (shown === get) shown = null
    }
  }, [own])
}
