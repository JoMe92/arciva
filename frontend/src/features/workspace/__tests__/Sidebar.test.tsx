import { fireEvent, render, screen, within } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { Sidebar } from '../components/Sidebar'
import type { DateTreeYearNode } from '../types'

const day = (date: string, count: number) => ({
  id: `2026__08__${date}`,
  label: `2026-08-${date}`,
  count,
  year: '2026',
  month: '08',
  day: date,
  parentYearId: '2026',
  parentMonthId: '2026__08',
})
const august = {
  id: '2026__08',
  label: 'August',
  count: 5,
  year: '2026',
  month: '08',
  parentYearId: '2026',
  days: [day('15', 3), day('02', 2)],
}
const dates: DateTreeYearNode[] = [
  { id: '2026', label: '2026', count: 5, year: '2026', months: [august] },
]

function show(selectedDateKey: string | null = null) {
  const onSelectDate = vi.fn()
  render(sidebar({ selectedDateKey, onSelectDate }))
  return onSelectDate
}

function sidebar({
  dateTree = dates,
  selectedDateKey = null,
  onSelectDate = vi.fn(),
  collapsed = false,
  drafts,
}: {
  dateTree?: DateTreeYearNode[]
  selectedDateKey?: string | null
  onSelectDate?: () => void
  collapsed?: boolean
  drafts?: React.ReactNode
}) {
  return (
    <Sidebar
      dateTree={dateTree}
      projectOverview={null}
      onRenameProject={vi.fn()}
      onProjectOverviewChange={vi.fn()}
      onSelectDate={onSelectDate}
      selectedDateKey={selectedDateKey}
      collapsed={collapsed}
      drafts={drafts}
      onCollapse={vi.fn()}
      onExpand={vi.fn()}
    />
  )
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })

it('chooses a year and a month by their names, and opens them by their arrows', () => {
  const onSelectDate = show()
  fireEvent.click(button(/^2026/))
  expect(onSelectDate).toHaveBeenLastCalledWith(dates[0])
  // The arrow alone changes nothing about the photos.
  fireEvent.click(button('Months of 2026'))
  expect(onSelectDate).toHaveBeenCalledTimes(1)

  fireEvent.click(button(/^August/))
  expect(onSelectDate).toHaveBeenLastCalledWith(august)
  expect(screen.queryByRole('button', { name: /^2026-08-15/ })).toBeNull()
  fireEvent.click(button('Days of August'))
  fireEvent.click(button(/^2026-08-15/))
  expect(onSelectDate).toHaveBeenLastCalledWith(august.days[0])
})

it('shows what is chosen, and what it consists of', () => {
  show('2026__08')
  expect(button(/^August/)).toHaveAttribute('aria-current', 'date')
  expect(button(/^2026 ?5$/)).not.toHaveAttribute('aria-current')
  expect(button('Months of 2026')).toHaveAttribute('aria-expanded', 'true')
  expect(button(/^2026-08-02/)).toBeInTheDocument()

  // Closing it stays possible.
  fireEvent.click(button('Days of August'))
  expect(screen.queryByRole('button', { name: /^2026-08-02/ })).toBeNull()
})

it('keeps the order of the project sections when collapsed', () => {
  const drafts = <span>Draft</span>
  const { rerender } = render(sidebar({ drafts }))
  const names = ['Date', 'Overview', 'Collages, books and films']
  const sections = screen.getAllByRole('button', {
    name: /^(Date|Overview|Collages, books and films|Import)$/,
  })
  expect(sections.map((button) => button.textContent)).toEqual(names)
  rerender(sidebar({ drafts, collapsed: true }))
  const rail = within(screen.getByRole('toolbar', { name: 'Sidebar rail' }))
  const [, ...buttons] = rail.getAllByRole('button')
  expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual(names)
})

it('cannot be reached with the Tab key while it is closed', () => {
  const { container, rerender } = render(sidebar({}))
  const body = container.querySelector('[data-panel="body"]')
  expect(body).not.toHaveAttribute('inert')
  button('Collapse sidebar').focus()

  rerender(sidebar({ collapsed: true }))
  expect(body).toHaveAttribute('inert')
  // Whoever closed it with the keyboard goes on where it can be opened again.
  expect(button('Expand Project Overview panel')).toHaveFocus()
})

it('keeps focus on the section and follows motion changes while the project stays open', () => {
  const { rerender } = render(sidebar({ collapsed: true }))
  try {
    for (const reduce of [false, true]) {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: reduce && query === '(prefers-reduced-motion: reduce)',
      }))
      rerender(sidebar({ collapsed: true }))
      const rail = within(screen.getByRole('toolbar', { name: 'Sidebar rail' }))
      const date = rail.getByRole('button', { name: 'Date' })
      const target = document.getElementById(date.getAttribute('aria-controls')!)!
      target.scrollIntoView = vi.fn()
      fireEvent.click(date)
      rerender(sidebar({}))
      expect(target).toHaveFocus()
      expect(target.scrollIntoView).toHaveBeenCalledExactlyOnceWith({
        block: 'start',
        behavior: reduce ? 'auto' : 'smooth',
      })
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('reuses unchanged dates but selects through the current handler and shows new counts', () => {
  const count = vi.fn(() => 5)
  const dateTree = [
    {
      ...dates[0],
      get count() {
        return count()
      },
    },
  ]
  const first = vi.fn()
  const { rerender } = render(sidebar({ dateTree, onSelectDate: first }))
  expect(count).toHaveBeenCalled()
  count.mockClear()

  const current = vi.fn()
  rerender(sidebar({ dateTree, onSelectDate: current }))
  expect(count).not.toHaveBeenCalled()
  fireEvent.click(button('Months of 2026'))
  count.mockClear()
  fireEvent.click(button('Days of August'))
  expect(count).not.toHaveBeenCalled()
  fireEvent.click(button(/^2026-08-15/))
  expect(first).not.toHaveBeenCalled()
  expect(current).toHaveBeenCalledWith(august.days[0])

  rerender(sidebar({ dateTree: [{ ...dates[0], count: 8 }], selectedDateKey: august.days[0].id }))
  expect(button(/^2026 ?8$/)).toBeInTheDocument()
  expect(button(/^2026-08-15/)).toHaveAttribute('aria-current', 'date')
})

it('reveals a selected day when it arrives and respects closing its month afterwards', () => {
  const selectedDateKey = august.days[0].id
  const { rerender } = render(sidebar({ selectedDateKey, dateTree: [] }))
  rerender(sidebar({ selectedDateKey }))
  expect(button(/^2026-08-15/)).toHaveAttribute('aria-current', 'date')

  fireEvent.click(button('Days of August'))
  rerender(sidebar({ selectedDateKey, dateTree: [...dates] }))
  expect(button('Days of August')).toHaveAttribute('aria-expanded', 'false')
})

it('remembers open months when closing a year and reopening it', () => {
  show()
  fireEvent.click(button('Months of 2026'))
  fireEvent.click(button('Days of August'))
  fireEvent.click(button('Months of 2026'))
  expect(screen.queryByRole('button', { name: /^2026-08-15/ })).toBeNull()
  fireEvent.click(button('Months of 2026'))
  expect(button('Days of August')).toHaveAttribute('aria-expanded', 'true')
  expect(button(/^2026-08-15/)).toBeInTheDocument()
})
