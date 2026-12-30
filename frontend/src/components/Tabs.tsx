import { useCallback, useEffect, useRef, type ComponentType, type SVGProps } from 'react'
import { useScrollEdges } from '../shared/hooks/useScrollEdges'
import { t } from '../shared/i18n'

export type Tab<T extends string> = {
  value: T
  label: string
  /** Above the word. Either all tabs of a bar have one, or none. */
  icon?: ComponentType<SVGProps<SVGSVGElement>>
  /** Something in it differs from the beginning. */
  changed?: boolean
}

/** These keys go from tab to tab, which only one press of Tab reaches together. */
function moveBetweenTabs(event: React.KeyboardEvent<HTMLElement>) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
  const at = tabs.indexOf(document.activeElement as HTMLElement)
  const next = {
    ArrowRight: tabs[(at + 1) % tabs.length],
    ArrowLeft: tabs.at(at - 1),
    Home: tabs[0],
    End: tabs.at(-1),
  }[event.key]
  if (!next) return
  // Otherwise they would open another photo.
  event.preventDefault()
  event.stopPropagation()
  next.focus()
  next.click()
}

/** Parts of a panel, one of which is shown. At most six, or eight with an icon, with one word each. */
export default function Tabs<T extends string>({
  label,
  tabs,
  value,
  onChange,
  panelId,
}: {
  label: string
  tabs: Tab<T>[]
  value: T
  onChange: (value: T) => void
  /** The element that shows the part. */
  panelId: string
}) {
  const barRef = useRef<HTMLDivElement>(null)
  const watchEdges = useScrollEdges<HTMLDivElement>()
  const setBar = useCallback(
    (bar: HTMLDivElement | null) => {
      barRef.current = bar
      return watchEdges(bar)
    },
    [watchEdges]
  )
  useEffect(() => {
    // Reveal the choice within the strip. scrollIntoView would also move the page to
    // a strip far below the fold on load and every time the phone is turned.
    const show = () => {
      const bar = barRef.current
      const tab = bar?.querySelector('[aria-selected="true"]')
      if (!bar || !tab) return
      const strip = bar.getBoundingClientRect()
      const chosen = tab.getBoundingClientRect()
      if (chosen.left < strip.left) bar.scrollLeft += chosen.left - strip.left
      else if (chosen.right > strip.right) bar.scrollLeft += chosen.right - strip.right
    }
    show()
    window.addEventListener('resize', show)
    return () => window.removeEventListener('resize', show)
  }, [value])

  return (
    <div
      ref={setBar}
      role="tablist"
      aria-label={label}
      onKeyDown={moveBetweenTabs}
      className="tabs scrolls-on"
    >
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          role="tab"
          onMouseUp={leaveTab}
          id={`tab-${tab.value}`}
          aria-selected={tab.value === value}
          aria-controls={panelId}
          tabIndex={tab.value === value ? 0 : -1}
          onClick={() => onChange(tab.value)}
          className={`tab ${tab.icon ? 'tab--icon' : ''}`}
        >
          {tab.icon ? <tab.icon className="h-5 w-5" aria-hidden="true" /> : null}
          {tab.label}
          {tab.changed ? ' ' : null}
          {tab.changed ? (
            <span
              role="img"
              aria-label={t('changed')}
              title={t('Changed')}
              className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-primary"
            />
          ) : null}
        </button>
      ))}
    </div>
  )
}

/**
 * After a mouse or a finger, the arrow keys belong to the photos again. Whoever comes with the Tab
 * key keeps them for the tabs. A dialog keeps the focus inside.
 */
function leaveTab({ currentTarget }: React.MouseEvent<HTMLElement>) {
  if (!currentTarget.closest('[role="dialog"]')) currentTarget.blur()
}
