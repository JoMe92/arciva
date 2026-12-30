import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import AppMenu from '../AppMenu'
import { OverflowMenu } from '../OverflowMenu'
import { usePageMenu } from '../pageMenu'

vi.mock('../../features/ai/useAi', async (original) => ({
  ...(await original<object>()),
  useAi: () => ({ data: { enabled: false } }),
}))
vi.mock('../modals/GeneralSettingsDialog', () => ({
  default: () => <div role="dialog" aria-label="Settings" />,
}))

const onNew = vi.fn()
function Page() {
  usePageMenu([{ key: 'new', label: 'New project', onSelect: onNew }])
  return (
    <main>
      <p>At {useLocation().pathname}</p>
      <a href="/trash">Trash</a>
      <input aria-label="Name" />
      <div role="dialog">Dialog</div>
    </main>
  )
}

const show = (path = '/') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Page />
      <AppMenu />
    </MemoryRouter>
  )
const entries = () =>
  screen.getAllByRole('menuitem').map((entry) => entry.getAttribute('data-menu-label'))

describe('AppMenu', () => {
  it('keeps a second menu from opening through a portal or on the page behind it', () => {
    const tileMenu = vi.fn()
    render(
      <MemoryRouter>
        <article onContextMenu={tileMenu}>
          <OverflowMenu
            label="Actions for Alps"
            items={[{ key: 'new', label: 'New project', onSelect: onNew }]}
          />
        </article>
        <AppMenu />
      </MemoryRouter>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Alps' }))
    const menu = screen.getByRole('menu', { name: 'Actions for Alps' })
    const entry = screen.getByRole('menuitem')
    expect(fireEvent.contextMenu(entry, { button: 2 })).toBe(false)
    // The menu key, then a right-click on the backdrop.
    expect(fireEvent.contextMenu(entry, { button: 0 })).toBe(false)
    expect(fireEvent.contextMenu(menu.parentElement!, { button: 2 })).toBe(false)
    expect(fireEvent.contextMenu(entry, { button: 2, shiftKey: true })).toBe(true)
    expect(tileMenu).not.toHaveBeenCalled()
    expect(screen.getAllByRole('menu')).toEqual([menu])
    expect(entry).toHaveFocus()
  })

  it('offers what the page can do and the other pages', () => {
    show()
    expect(fireEvent.contextMenu(screen.getByRole('main'), { button: 2 })).toBe(false)
    expect(entries()).toEqual([
      'New project',
      'Library',
      'Archive',
      'Color profiles',
      'Keyboard shortcuts',
      'Settings',
    ])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Library' }))
    expect(screen.getByText('At /library')).toBeInTheDocument()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('has a menu for links', () => {
    show()
    fireEvent.contextMenu(screen.getByRole('link'), { button: 2 })
    expect(entries().slice(0, 2)).toEqual(['Open', 'Open in new tab'])
    for (const entry of screen.getAllByRole('menuitem'))
      expect(entry.querySelector('svg')).not.toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Open' }))
    expect(screen.getByText('At /trash')).toBeInTheDocument()
  })

  it('leaves fields to the browser, and shows nothing for the page behind a dialog', () => {
    show()
    expect(fireEvent.contextMenu(screen.getByLabelText('Name'), { button: 2 })).toBe(true)
    expect(fireEvent.contextMenu(screen.getByRole('dialog'), { button: 2 })).toBe(false)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('shortcuts of every page', () => {
  const page = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <Where />
        <input aria-label="Name" />
        <AppMenu />
      </MemoryRouter>
    )
  const Where = () => <p>At {useLocation().pathname}</p>

  it('goes to the pages, but not while the user writes', () => {
    page('/')
    fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'L', shiftKey: true })
    fireEvent.keyDown(document.body, { key: 'l' })
    expect(screen.getByText('At /')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'L', shiftKey: true })
    expect(screen.getByText('At /library')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'A', shiftKey: true })
    expect(screen.getByText('At /archive')).toBeInTheDocument()
  })

  it('shows project search but no new project in the archive', () => {
    page('/archive')
    fireEvent.keyDown(document.body, { key: '?' })
    expect(screen.getByRole('heading', { name: 'Archive' })).toBeInTheDocument()
    expect(screen.getByText('Search the projects')).toBeInTheDocument()
    expect(screen.queryByText('N')).toBeNull()
    expect(screen.queryByText('A')).toBeNull()
  })

  it('shows the shortcuts of the page', () => {
    page('/library')
    // Some keyboards need Shift for it.
    fireEvent.keyDown(document.body, { key: '?', shiftKey: true })
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Library' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Everywhere' })).toBeInTheDocument()
    // Nothing happens behind the dialog.
    fireEvent.keyDown(document.body, { key: 'P', shiftKey: true })
    expect(screen.getByText('At /library')).toBeInTheDocument()
  })
})
