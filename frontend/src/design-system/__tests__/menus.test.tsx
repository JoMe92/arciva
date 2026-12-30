import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import List, { ListRow } from '../../components/List'
import { OverflowMenu } from '../../components/OverflowMenu'
import TrashIcon from '../../shared/icons/TrashIcon'

const sources = import.meta.glob<string>(['/src/**/*.tsx', '!/src/**/__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
})

describe('one menu and one target per entry (MENU-5, MENU-10, MENU-12)', () => {
  it('only implements menus and menu buttons in the shared components', () => {
    const owners = (pattern: RegExp) =>
      Object.keys(sources)
        .filter((path) => pattern.test(sources[path]))
        .sort()
    expect(owners(/\srole=["']menu["']/)).toEqual([
      '/src/components/ContextMenu.tsx',
      '/src/components/OverflowMenu.tsx',
    ])
    expect(owners(/\saria-haspopup=["']menu["']/)).toEqual(['/src/components/OverflowMenu.tsx'])
    expect(owners(/\srole=(?:\{[^}]*?)?["']menuitem/)).toEqual([
      '/src/components/MenuEntries.tsx',
      '/src/components/PhotoFlags.tsx',
      '/src/features/workspace/components/CullingRows.tsx',
    ])
  })

  it('keeps focus, icons, hints and the switch on the command itself', () => {
    const choose = vi.fn()
    render(
      <OverflowMenu
        label="Actions for Summer"
        items={[
          { key: 'names', label: 'File names', checked: false, onSelect: choose },
          { key: 'rename', label: 'Rename…', hint: 'Summer', shortcut: 'R', onSelect: vi.fn() },
        ]}
      />
    )
    fireEvent.click(screen.getByRole('button'))
    const menu = within(screen.getByRole('menu', { name: 'Actions for Summer' }))
    const toggle = menu.getByRole('menuitemcheckbox', { name: 'File names', checked: false })
    const rename = menu.getByRole('menuitem', { name: 'Rename…' })
    expect(rename).toHaveAccessibleDescription('Summer')
    expect(rename).toHaveAttribute('aria-keyshortcuts', 'R')
    for (const entry of [toggle, rename]) {
      expect(entry).toHaveClass('menu-item')
      expect(entry).not.toHaveClass('btn')
      expect(
        entry.querySelector('button, a, input, select, summary, [tabindex], [role]')
      ).toBeNull()
    }
    const indicator = toggle.querySelector('.switch')!
    expect(indicator).toHaveAttribute('aria-hidden', 'true')
    fireEvent.click(indicator)
    expect(choose).toHaveBeenCalledOnce()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('keeps the row and its quiet menu button separate, with deletion last (MENU-1, LIST-6)', () => {
    const open = vi.fn()
    render(
      <List>
        <ListRow
          title="Summer"
          onOpen={open}
          actions={[
            {
              key: 'delete',
              label: 'Delete…',
              icon: <TrashIcon />,
              danger: true,
              onSelect: vi.fn(),
            },
            { key: 'rename', label: 'Rename…', onSelect: vi.fn() },
          ]}
        />
      </List>
    )
    const dots = screen.getByRole('button', { name: 'Actions for Summer' })
    expect(dots).toHaveClass('icon-button', 'icon-button--plain')
    expect(screen.getByRole('button', { name: 'Summer' })).not.toContainElement(dots)
    fireEvent.click(dots)
    const remove = screen.getByRole('menuitem', { name: 'Delete…' })
    expect(remove).toHaveClass('menu-item--danger')
    expect(remove.previousElementSibling).toBe(screen.getByRole('separator'))
    expect(remove.querySelector('svg')).not.toBeNull()
    expect(open).not.toHaveBeenCalled()
  })
})
