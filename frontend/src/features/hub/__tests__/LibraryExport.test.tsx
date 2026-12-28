import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getAsset } from '../../../shared/api/assets'
import { exportAsImages } from '../../../shared/api/exports'
import type { ImageHubAsset } from '../../../shared/api/hub'
import ExportDialog from '../../workspace/ExportDialog'
import PhotoDetailsDialog from '../components/PhotoDetailsDialog'
import { hasLatestEdits } from '../utils'

vi.mock('../../../shared/api/exports', () => ({
  exportAsImages: vi.fn(async () => [new File(['x'], 'a.jpg')]),
  exportSelectedPhotos: vi.fn(),
}))
vi.mock('../../../shared/hooks/useHomeWaiting', () => ({ useHomeWaiting: () => ({}) }))
vi.mock('../../../shared/api/assets', () => ({ getAsset: vi.fn() }))
vi.mock('../../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))

const project = (id: string, linked_at: string, edits: Record<string, unknown> | null) => ({
  project_id: id,
  title: id,
  linked_at,
  metadata_state: { edits },
})
const asset = (projects: ImageHubAsset['projects']): ImageHubAsset => ({
  asset_id: 'a',
  original_filename: 'a.jpg',
  type: 'JPEG',
  projects,
})

beforeEach(() => {
  localStorage.clear()
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('knows whether the project a photo was added to last has edits', () => {
  const edited = project('old', '2026-01-01T00:00:00Z', { quick_fix: { crop: {} } })
  const plain = project('new', '2026-02-01T00:00:00Z', null)
  expect(hasLatestEdits(asset([edited]))).toBe(true)
  expect(hasLatestEdits(asset([edited, plain]))).toBe(false)
  expect(hasLatestEdits(asset([]))).toBe(false)
  expect(hasLatestEdits(asset(undefined))).toBe(false)
})

it('exports a photo without a project, as it was taken if wanted', async () => {
  render(
    <ExportDialog isOpen projectId={null} photos={[{ id: 'a', edited: true }]} onClose={() => {}} />
  )
  fireEvent.click(screen.getByRole('checkbox', { name: /With my edits/ }))
  fireEvent.click(screen.getByRole('button', { name: 'Export' }))
  await waitFor(() => expect(exportAsImages).toHaveBeenCalled())
  expect(vi.mocked(exportAsImages).mock.calls[0][0]).toMatchObject({
    projectId: null,
    photoIds: ['a'],
    includeEdits: false,
  })
})

it('asks about edits only if there are some', () => {
  render(<ExportDialog isOpen projectId={null} photos={[{ id: 'a' }]} onClose={() => {}} />)
  expect(screen.queryByRole('checkbox', { name: /With my edits/ })).toBeNull()
})

it('shows camera and exposure, and leads to the date', async () => {
  vi.mocked(getAsset).mockResolvedValue({
    id: 'a',
    original_filename: 'a.jpg',
    size_bytes: 2048,
    metadata: { 'EXIF:Model': 'X-T5', 'EXIF:FNumber': 2.8, 'EXIF:ISO': 400 },
  } as unknown as Awaited<ReturnType<typeof getAsset>>)
  const onChangeDate = vi.fn()
  const client = new QueryClient()
  const dialog = (analogTools: boolean) => (
    <QueryClientProvider client={client}>
      <PhotoDetailsDialog
        photo={asset([])}
        analogTools={analogTools}
        onChangeTexts={() => {}}
        onChangeFilmData={() => {}}
        onChangeDate={onChangeDate}
        onChangePlace={() => {}}
        onClose={() => {}}
      />
    </QueryClientProvider>
  )
  const { rerender } = render(dialog(false))
  expect(await screen.findAllByText('X-T5')).not.toHaveLength(0)
  // Nothing is entered here, so "×" is the only way out that has a button (D187).
  expect(screen.getAllByRole('button', { name: /^(Close|Cancel|Done)/ })).toHaveLength(1)
  expect(screen.getByText(/f\/2\.8/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: /Change capture date/ }))
  expect(onChangeDate).toHaveBeenCalled()

  expect(screen.queryByRole('button', { name: 'Film data…' })).toBeNull()
  rerender(dialog(true))
  expect(screen.getByRole('button', { name: 'Film data…' })).toBeInTheDocument()
})
