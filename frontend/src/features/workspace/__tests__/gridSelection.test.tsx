import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import german from '../../../locales/de'
import type { ImageHubAsset } from '../../../shared/api/hub'
import { setTexts } from '../../../shared/i18n'
import AssetTile from '../../hub/components/AssetTile'
import { GridView } from '../components/Views'
import type { Photo } from '../types'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const PHOTOS = ['a', 'b'].map(
  (id) => ({ id, name: `${id}.jpg`, type: 'JPEG', tag: 'None', status: 'READY' }) as Photo
)

it('adds a photo of a project to the selection with its circle', () => {
  const onSelect = vi.fn()
  const onOpen = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GridView
        items={PHOTOS}
        size={100}
        onOpen={onOpen}
        onSelect={onSelect}
        selectedIds={new Set(['a'])}
      />
    </QueryClientProvider>
  )
  expect(screen.getByRole('button', { name: 'Select a.jpg' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  const circle = screen.getByRole('button', { name: 'Select b.jpg' })
  expect(circle).toHaveAttribute('aria-pressed', 'false')
  // The mouse need not be over the tile to discover how to add another photo.
  expect(circle).not.toHaveClass('opacity-0')
  fireEvent.click(circle)
  expect(onSelect).toHaveBeenLastCalledWith(1, { shiftKey: false, ctrlKey: true })
  fireEvent.click(circle, { shiftKey: true })
  expect(onSelect).toHaveBeenLastCalledWith(1, { shiftKey: true, ctrlKey: false })
  expect(onOpen).not.toHaveBeenCalled()

  const tile = screen.getByRole('button', { name: 'Open b.jpg' })
  fireEvent.click(tile)
  expect(onSelect).toHaveBeenLastCalledWith(1, { shiftKey: false, ctrlKey: false, metaKey: false })
  fireEvent.click(tile, { metaKey: true })
  expect(onSelect).toHaveBeenLastCalledWith(1, { shiftKey: false, ctrlKey: false, metaKey: true })
  expect(onOpen).not.toHaveBeenCalled()
  fireEvent.doubleClick(tile)
  expect(onOpen).toHaveBeenCalledWith(1)
})

it('keeps tap to open until selection starts on a phone', () => {
  const onOpen = vi.fn()
  const onSelect = vi.fn()
  const client = new QueryClient()
  const grid = (selecting: boolean) => (
    <QueryClientProvider client={client}>
      <GridView
        items={PHOTOS}
        size={100}
        compact
        selecting={selecting}
        onOpen={onOpen}
        onSelect={onSelect}
      />
    </QueryClientProvider>
  )
  const { rerender } = render(grid(false))
  expect(screen.queryByRole('button', { name: 'Select b.jpg' })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Open b.jpg' }))
  expect(onOpen).toHaveBeenCalledWith(1)
  expect(onSelect).not.toHaveBeenCalled()
  rerender(grid(true))
  fireEvent.click(screen.getByRole('button', { name: 'Select b.jpg' }))
  expect(onSelect).toHaveBeenCalledWith(1, { ctrlKey: true })
  expect(onOpen).toHaveBeenCalledOnce()
})

it('selects a photo of the library with its circle, while a click opens it', () => {
  const onClick = vi.fn()
  const onSelect = vi.fn()
  const primary = {
    asset_id: 'a',
    original_filename: 'a.jpg',
    type: 'JPEG',
    rating: 4,
    projects: [{ project_id: 'p', title: 'Lisbon', linked_at: '' }],
  } as ImageHubAsset
  render(
    <AssetTile
      tile={{ id: 'a', primary, assetIds: ['a'] } as never}
      viewMode="grid"
      onClick={onClick}
      onSelect={onSelect}
    />
  )
  const circle = screen.getByRole('button', { name: 'Select a.jpg' })
  expect(circle).toHaveClass('opacity-0')
  fireEvent.click(circle)
  expect(onSelect).toHaveBeenCalledOnce()
  expect(onClick).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /^a\.jpg, .*4 stars$/ }))
  expect(onClick).toHaveBeenCalledOnce()
  // Stars belong to a project, which the library does not show otherwise.
  expect(screen.getByTitle('Rated in Lisbon')).toBeInTheDocument()
})

it('draws the rating on a selected phone tile and names it in German', () => {
  const primary: ImageHubAsset = {
    asset_id: 'a',
    original_filename: 'a.jpg',
    type: 'JPEG',
    rating: 1,
  }
  const tile = { id: 'a', primary, assetIds: ['a'], isPaired: false }
  setTexts(german.texts)
  try {
    render(<AssetTile tile={tile} viewMode="grid" onClick={vi.fn()} compact selected />)
    const photo = screen.getByRole('button', { pressed: true })
    expect(photo).toHaveTextContent(/^1$/)
    expect(photo.querySelector('.badge--photo svg[fill="currentColor"]')).toHaveAttribute(
      'aria-hidden',
      'true'
    )
    expect(photo).toHaveAccessibleName(/^a\.jpg, .*1 Stern$/)
  } finally {
    setTexts({})
  }
})

it('says on a small tile only that the photo is in the project, without a badge below it', () => {
  const primary = { asset_id: 'a', original_filename: 'a.nef', type: 'RAW', projects: [] }
  const tile = { id: 'a', primary, assetIds: ['a'] } as never
  render(<AssetTile tile={tile} viewMode="grid" onClick={vi.fn()} compact disabled />)
  expect(screen.getByText('In project')).toBeInTheDocument()
  expect(screen.queryByText('RAW')).toBeNull()
})
