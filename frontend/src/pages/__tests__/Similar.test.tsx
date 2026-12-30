import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import Similar from '../Similar'
import { fetchSimilarPhotos, keepSimilarPhotos } from '../../shared/api/similar'
import { moveToTrash, restoreFromTrash } from '../../shared/api/trash'
import { ThemeProvider } from '../../shared/theme'

vi.mock('../../shared/api/similar', () => ({
  SIMILAR_GROUPS: 30,
  fetchSimilarPhotos: vi.fn(),
  keepSimilarPhotos: vi.fn(),
}))
vi.mock('../../shared/api/trash', () => ({ moveToTrash: vi.fn(), restoreFromTrash: vi.fn() }))
vi.mock('../../features/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'test-user' }, logout: vi.fn() }),
}))

const shot = (id: string, raw?: string) => ({
  asset: { asset_id: id, original_filename: `${id}.jpg`, type: 'JPEG' as const },
  asset_ids: raw ? [id, raw] : [id],
})
const GROUP = { shots: [shot('one'), shot('two', 'two-raw'), shot('three')], best_asset_id: 'one' }

function show(groups = [GROUP], total = groups.length, photos = 3, compared = photos) {
  vi.mocked(fetchSimilarPhotos).mockResolvedValue({ groups, total, photos, compared })
  render(
    <ThemeProvider>
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/similar']}>
          <Similar />
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

describe('Similar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(moveToTrash).mockImplementation(async (ids) => ({ changed: ids.length }))
    vi.mocked(restoreFromTrash).mockImplementation(async (ids) => ({ changed: ids.length }))
  })

  it('does not offer to restore the whole stack after a partial move', async () => {
    vi.mocked(moveToTrash).mockResolvedValueOnce({ changed: 1 })
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Mark the others' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The list changed.')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('keeps the best photo and brings the others back', async () => {
    show()
    const keep = await screen.findByRole('button', { name: 'Mark the others' })
    fireEvent.click(keep)
    expect(keep).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Move to trash' }))
    // The RAW file goes with its JPEG.
    await waitFor(() => expect(moveToTrash).toHaveBeenCalledWith(['two', 'two-raw', 'three']))
    expect(await screen.findByText('2 photos moved to the trash.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(restoreFromTrash).toHaveBeenCalledWith(['two', 'two-raw', 'three']))
  })

  it('selects with the key above Enter on a Mac, which has no other one to delete', async () => {
    const mac = vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('MacIntel')
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Open two.jpg' }))
    const dialog = screen.getByRole('dialog')
    fireEvent.keyDown(dialog, { key: 'Backspace' })
    expect(within(dialog).getByRole('button', { name: 'Select two.jpg' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    mac.mockRestore()
  })

  it('draws and names the suggested shot until the user selects it', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Open two.jpg' }))
    const viewer = within(screen.getByRole('dialog', { name: 'Similar photos' }))
    const shots = within(viewer.getByRole('group', { name: 'Shots' }))
    const best = shots.getByRole('button', { name: /^Show one\.jpg/ })
    expect(best).toHaveTextContent(/^$/)
    expect(best.querySelector('svg[fill="currentColor"]')).toHaveAttribute('aria-hidden', 'true')
    expect(best).toHaveAccessibleName('Show one.jpg, Suggested')
    expect(shots.getByRole('button', { name: 'Show two.jpg' }).querySelector('svg')).toBeNull()

    fireEvent.click(best)
    fireEvent.click(viewer.getByRole('button', { name: 'Select one.jpg' }))
    expect(best).toHaveAccessibleName('Show one.jpg, Selected')
    expect(best.querySelector('.badge--photo')).toBeNull()
  })

  it('selects photos in the large view', async () => {
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Open two.jpg' }))
    const dialog = screen.getByRole('dialog', { name: 'Similar photos' })
    expect(within(dialog).getByTestId('photo-area')).toHaveClass('bg-photo-ground')
    expect(dialog).toHaveClass('bg-photo-backdrop', 'text-on-photo')
    expect(within(dialog).getByText('2 of 3')).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: 'x' })
    expect(within(dialog).getByRole('button', { name: 'Select two.jpg' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' })
    expect(within(dialog).getByText('1 of 3 · Suggested')).toBeInTheDocument()
    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('1 selected')).toBeInTheDocument()
  })

  it('is done with a group whose photos all stay, and can bring it back', async () => {
    show()
    const files = ['one', 'two', 'two-raw', 'three']
    const keep = await screen.findByRole('button', { name: 'Keep all' })
    vi.mocked(fetchSimilarPhotos).mockResolvedValue({
      groups: [],
      total: 0,
      photos: 3,
      compared: 3,
    })
    fireEvent.click(keep)
    expect(await screen.findByText('No similar photos')).toBeInTheDocument()
    expect(keepSimilarPhotos).toHaveBeenCalledWith(files, true)
    expect(moveToTrash).not.toHaveBeenCalled()
    vi.mocked(fetchSimilarPhotos).mockResolvedValue({
      groups: [GROUP],
      total: 1,
      photos: 3,
      compared: 3,
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(keepSimilarPhotos).toHaveBeenLastCalledWith(files, false))
    expect(await screen.findByRole('button', { name: 'Keep all' })).toBeInTheDocument()
  })

  it('shows more groups on request', async () => {
    show([GROUP], 40)
    fireEvent.click(await screen.findByRole('button', { name: 'Show more groups (39)' }))
    await waitFor(() => expect(fetchSimilarPhotos).toHaveBeenLastCalledWith(undefined, 60))
  })

  it('says when there is nothing similar', async () => {
    show([])
    expect(await screen.findByText('No similar photos')).toBeInTheDocument()
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument()
  })

  it('says how far the comparison is instead of that nothing is similar', async () => {
    show([], 0, 5000, 1200)
    expect(await screen.findByText('1,200 of 5,000 photos compared')).toBeInTheDocument()
    const bar = screen.getByRole('progressbar', { name: 'Compared photos' })
    expect(bar).toHaveAttribute('value', '1200')
    expect(bar).toHaveAttribute('max', '5000')
    expect(screen.queryByText('No similar photos')).not.toBeInTheDocument()
  })

  it('shows the groups found so far while the rest is compared', async () => {
    show([GROUP], 1, 5000, 4990)
    expect(await screen.findByRole('button', { name: 'Mark the others' })).toBeInTheDocument()
    expect(screen.getByText('4,990 of 5,000 photos compared')).toBeInTheDocument()
    expect(screen.getByText(/More groups may follow/)).toBeInTheDocument()
  })
})
