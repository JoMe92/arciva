import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import type { ImageHubAsset } from '../../../shared/api/hub'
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
  fireEvent.click(circle)
  expect(onSelect).toHaveBeenLastCalledWith(1, { shiftKey: false, ctrlKey: true })
  fireEvent.click(circle, { shiftKey: true })
  expect(onSelect).toHaveBeenLastCalledWith(1, { shiftKey: true, ctrlKey: false })
  expect(onOpen).not.toHaveBeenCalled()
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
  fireEvent.click(screen.getByRole('button', { name: 'Select a.jpg' }))
  expect(onSelect).toHaveBeenCalledOnce()
  expect(onClick).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: /^a\.jpg/ }))
  expect(onClick).toHaveBeenCalledOnce()
  // Stars belong to a project, which the library does not show otherwise.
  expect(screen.getByTitle('Rated in Lisbon')).toBeInTheDocument()
})

it('says on a small tile only that the photo is in the project, without a badge below it', () => {
  const primary = { asset_id: 'a', original_filename: 'a.nef', type: 'RAW', projects: [] }
  const tile = { id: 'a', primary, assetIds: ['a'] } as never
  render(<AssetTile tile={tile} viewMode="grid" onClick={vi.fn()} compact disabled />)
  expect(screen.getByText('In project')).toBeInTheDocument()
  expect(screen.queryByText('RAW')).toBeNull()
})
