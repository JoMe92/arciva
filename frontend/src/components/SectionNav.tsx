import { useEffect, useRef, useState } from 'react'
import { useReportPart } from '../shared/openDialogs'

export type Section = { id: string; label: string }

/** How far below the edge a section may begin and still be the one that is read. */
const NEAR_PX = 80

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ block: 'start' })

/**
 * The parts of a long dialog: leads to them, and marks the one that is shown.
 * Everything stays on one page, so that it can also be found by scrolling.
 */
export default function SectionNav({
  label,
  sections,
  first,
  request,
}: {
  label: string
  sections: Section[]
  /** The section to begin with. */
  first?: string
  /** Leads there again whenever it changes, for somebody who has gone on meanwhile. */
  request?: unknown
}) {
  const navRef = useRef<HTMLElement>(null)
  const [current, setCurrent] = useState(first ?? sections[0].id)
  const ids = sections.map(({ id }) => id).join(' ')

  useEffect(() => {
    if (first) go(first)
  }, [first, request])
  useReportPart(navRef, sections.find(({ id }) => id === current)?.label)

  useEffect(() => {
    const scroller = document.getElementById(ids.split(' ')[0])?.closest('.overflow-y-auto')
    if (!scroller) return
    const mark = () => {
      const edge = scroller.getBoundingClientRect().top + NEAR_PX
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2
      const passed = ids
        .split(' ')
        .filter((id) => (document.getElementById(id)?.getBoundingClientRect().top ?? 0) <= edge)
      // The last one is often too short to reach the edge.
      setCurrent((atEnd ? ids.split(' ').at(-1) : passed.at(-1)) ?? ids.split(' ')[0])
    }
    scroller.addEventListener('scroll', mark, { passive: true })
    return () => scroller.removeEventListener('scroll', mark)
  }, [ids])

  return (
    <nav
      ref={navRef}
      aria-label={label}
      className="no-scrollbar flex flex-shrink-0 gap-1 overflow-x-auto border-b border-border px-2 py-1.5 sm:px-4"
    >
      {sections.map(({ id, label: name }) => (
        <button
          key={id}
          type="button"
          aria-current={current === id ? 'true' : undefined}
          data-active={current === id || undefined}
          onClick={() => {
            go(id)
            setCurrent(id)
          }}
          className="nav-link pointer-coarse:h-11"
        >
          {name}
        </button>
      ))}
    </nav>
  )
}
