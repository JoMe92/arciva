import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import CullingRows from '../components/CullingRows'
import { buildPhotoMenu } from '../PhotoMenu'

describe('the menu of a photo', () => {
  it('only has what can be done now, in groups', () => {
    const onRemove = vi.fn()
    const onToProject = vi.fn()
    const items = buildPhotoMenu(
      {
        photoOnly: false,
        onEdit: vi.fn(),
        onInfo: vi.fn(),
        onPasteEdits: vi.fn(),
        stack: { open: false },
        onToProject,
        onRemove,
      },
      3
    )
    expect(items.map(({ label, separated }) => [label, separated])).toEqual([
      ['Edit', true],
      ['Info', false],
      ['Paste edits', true],
      ['Add 3 photos to project…', true],
      ['New project from 3 photos…', false],
      ['Remove from project', true],
      ['Move to trash', false],
    ])
    items.at(-1)!.onSelect()
    expect(onRemove).toHaveBeenCalledWith('trash')
    items.at(-3)!.onSelect()
    expect(onToProject).toHaveBeenCalledWith(true)
  })

  it('starts a collage, a book or a film after the export', () => {
    const onCompose = vi.fn()
    const items = buildPhotoMenu({
      photoOnly: false,
      onExport: vi.fn(),
      onCompose,
      stack: { open: false },
    })
    expect(items.map(({ label }) => label)).toEqual(['Export…', 'New collage, book or film…'])
    items[1].onSelect()
    expect(onCompose).toHaveBeenCalled()
  })

  it('rates the photos, and takes the same rating away', () => {
    const onChange = vi.fn()
    render(
      <CullingRows
        value={{ rating: 3, tag: 'Red', picked: false, rejected: false }}
        onChange={onChange}
      />
    )
    const choose = (role: string, name: string) => fireEvent.click(screen.getByRole(role, { name }))
    expect(screen.getByRole('menuitemradio', { name: 'Rate 3 stars' })).toBeChecked()
    expect(screen.getByRole('menuitemcheckbox', { name: 'Pick' })).toHaveTextContent('Pick')
    expect(screen.getByRole('menuitemcheckbox', { name: 'Reject' })).toHaveTextContent('Reject')
    choose('menuitemradio', 'Rate 3 stars')
    choose('menuitemradio', 'Rate 5 stars')
    choose('menuitemcheckbox', 'Pick')
    choose('menuitemradio', 'Red label')
    choose('menuitemradio', 'Blue label')
    expect(onChange.mock.calls.map(([patch]) => patch)).toEqual([
      { rating: 0 },
      { rating: 5 },
      { picked: true },
      { tag: 'None' },
      { tag: 'Blue' },
    ])
  })
})
