import { fireEvent, render, screen } from '@testing-library/react'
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
  render(
    <Sidebar
      dateTree={dates}
      projectOverview={null}
      onRenameProject={vi.fn()}
      onProjectOverviewChange={vi.fn()}
      onOpenImport={vi.fn()}
      onSelectDate={onSelectDate}
      selectedDateKey={selectedDateKey}
      collapsed={false}
      onCollapse={vi.fn()}
      onExpand={vi.fn()}
    />
  )
  return onSelectDate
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
