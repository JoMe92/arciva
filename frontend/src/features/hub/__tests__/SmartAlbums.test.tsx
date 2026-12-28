import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import SmartAlbums, { AlbumNameForm } from '../components/SmartAlbums'
import { buildFilters, filtersOfAlbum, sameFilters } from '../utils'
import { deleteAlbum, saveAlbum, type SmartAlbum } from '../../../shared/api/smartAlbums'

vi.mock('../../../shared/api/smartAlbums', () => ({ saveAlbum: vi.fn(), deleteAlbum: vi.fn() }))

const best: SmartAlbum = {
  id: 'a1',
  name: 'Best RAW',
  filters: { search: 'sea', ratings: [4], types: ['RAW', 'JPEG'], cameras: ['X-T5'] },
}

const onNaming = vi.fn()

function show(props: Partial<Parameters<typeof SmartAlbums>[0]>) {
  const onOpen = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SmartAlbums albums={[best]} naming={false} onNaming={onNaming} onOpen={onOpen} {...props} />
    </QueryClientProvider>
  )
  return onOpen
}

describe('smart albums', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(saveAlbum).mockResolvedValue(best)
    vi.mocked(deleteAlbum).mockResolvedValue()
  })

  it('sets the filters it was saved with', () => {
    const again = buildFilters(filtersOfAlbum(best.filters), 'sea')
    expect(sameFilters(again, best.filters)).toBe(true)
    expect(sameFilters({ ...again, types: ['JPEG', 'RAW'] }, best.filters)).toBe(true)
    expect(sameFilters({ ...again, ratings: [5] }, best.filters)).toBe(false)
    expect(sameFilters(undefined, best.filters)).toBe(false)
  })

  it('opens and closes an album', () => {
    const onOpen = show({})
    fireEvent.click(screen.getByRole('button', { name: 'Best RAW' }))
    expect(onOpen).toHaveBeenLastCalledWith(best)
  })

  it('saves the filters under a name', async () => {
    const onClose = vi.fn()
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AlbumNameForm albums={[best]} filters={{ ratings: [5] }} onClose={onClose} />
      </QueryClientProvider>
    )
    const input = screen.getByRole('textbox', { name: 'Name of the album' })
    fireEvent.change(input, { target: { value: 'Best RAW' } })
    expect(screen.getByRole('button', { name: 'Replace' })).toBeEnabled()
    fireEvent.change(input, { target: { value: ' Five stars ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saveAlbum).toHaveBeenCalled())
    expect(vi.mocked(saveAlbum).mock.calls[0][0]).toEqual({
      name: 'Five stars',
      filters: { ratings: [5] },
    })
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('takes no row of its own while a filter is set', () => {
    show({ albums: [], filters: { ratings: [5] } })
    expect(document.querySelector('.flex')).toBeNull()
  })

  it('asks before it deletes the open album', async () => {
    const onOpen = show({ active: best, filters: best.filters })
    fireEvent.click(screen.getByRole('button', { name: 'Best RAW' }))
    expect(onOpen).toHaveBeenLastCalledWith(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Delete album' }))
    expect(deleteAlbum).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Delete “Best RAW”' }))
    await waitFor(() => expect(vi.mocked(deleteAlbum).mock.calls[0][0]).toBe('a1'))
  })
})
