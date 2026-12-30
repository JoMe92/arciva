import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import Tabs from '../Tabs'

const VALUES = ['light', 'color', 'crop']
/** Opens another photo with the same keys. */
const page = vi.fn()

function Example() {
  const [value, setValue] = useState('light')
  const tabs = VALUES.map((name) => ({ value: name, label: name }))
  return <Tabs label="Parts" tabs={tabs} value={value} onChange={setValue} panelId="panel" />
}
const press = (key: string, more = {}) =>
  fireEvent.keyDown(document.activeElement!, { key, ...more })

afterEach(() => {
  window.removeEventListener('keydown', page)
  page.mockClear()
})

it('reveals just the selected tab without scrolling the page on resize', () => {
  render(<Example />)
  const bar = screen.getByRole('tablist')
  const tab = screen.getByRole('tab', { selected: true })
  bar.getBoundingClientRect = () => new DOMRect(10, 800, 200, 44)
  tab.getBoundingClientRect = () => new DOMRect(150, 800, 100, 44)
  tab.scrollIntoView = vi.fn()
  fireEvent.resize(window)
  expect(tab.scrollIntoView).not.toHaveBeenCalled()
  expect(bar.scrollLeft).toBe(40)
  tab.getBoundingClientRect = () => new DOMRect(-5, 800, 100, 44)
  fireEvent.resize(window)
  expect(bar.scrollLeft).toBe(25)
})

it('keeps the keys that go from tab to tab for itself', () => {
  window.addEventListener('keydown', page)
  render(<Example />)
  screen.getByRole('tab', { name: 'light' }).focus()
  for (const [key, name] of [
    ['End', 'crop'],
    ['ArrowRight', 'light'],
    ['ArrowLeft', 'crop'],
    ['Home', 'light'],
    ['ArrowRight', 'color'],
  ]) {
    press(key)
    const tab = screen.getByRole('tab', { name })
    expect(tab).toHaveFocus()
    expect(tab).toHaveAttribute('aria-selected', 'true')
  }
  expect(page).not.toHaveBeenCalled()

  press('Home', { ctrlKey: true })
  press('5')
  expect(page).toHaveBeenCalledTimes(2)
})
