import { useEffect, useRef } from 'react'
import { t } from '../shared/i18n'

export type Tab<T extends string> = {
  value: T
  label: string
  /** Something in it differs from the beginning. */
  changed?: boolean
}

/** The arrow keys go from tab to tab, which only one press of Tab reaches together. */
function moveBetweenTabs(event: React.KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
  if (!step) return
  // Otherwise they would open the next photo.
  event.preventDefault()
  event.stopPropagation()
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')]
  const at = tabs.indexOf(document.activeElement as HTMLElement)
  const next = tabs[(at + step + tabs.length) % tabs.length]
  next.focus()
  next.click()
}

/**
 * After a mouse or a finger, the arrow keys belong to the photos again. Whoever comes with the Tab
 * key keeps them for the tabs. A dialog keeps the focus inside.
 */
function leaveTab({ currentTarget }: React.MouseEvent<HTMLElement>) {
  if (!currentTarget.closest('[role="dialog"]')) currentTarget.blur()
}

/** Parts of a panel, one of which is shown. At most six, with one word each. */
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
  useEffect(() => {
    // On a narrow phone, the chosen one may be outside.
    barRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView?.({ inline: 'nearest', block: 'nearest' })
  }, [value])

  return (
    <div
      ref={barRef}
      role="tablist"
      aria-label={label}
      onKeyDown={moveBetweenTabs}
      className="tabs"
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
          className="tab"
        >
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
