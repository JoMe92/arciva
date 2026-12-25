import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { reprocessAsset } from '../../../shared/api/assets'
import type { DamagedPhoto, ProcessingState } from '../../../shared/api/processing'
import DamagedPhotosNotice from '../components/DamagedPhotosNotice'

vi.mock('../../../shared/api/assets', () => ({ reprocessAsset: vi.fn() }))

const photo = (id: string, values: Partial<DamagedPhoto> = {}): DamagedPhoto => ({
  asset_id: id,
  name: `${id}.jpg`,
  warnings: ['DERIVATIVES_FAILED'],
  projects: [],
  ...values,
})
const show = (broken: DamagedPhoto[], path = '/library', state: Partial<ProcessingState> = {}) => {
  const client = new QueryClient()
  client.setQueryData(['processing-state'], {
    running: true,
    waiting: 0,
    originals: 'connected',
    broken,
    ...state,
  })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <DamagedPhotosNotice />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(reprocessAsset).mockReset()
})

it('names photos that could not be read until the user has closed it', () => {
  const { unmount } = show([photo('IMG_7')])
  expect(screen.getByRole('status')).toHaveTextContent('1 photo damaged')
  expect(screen.getByText(/IMG_7.jpg/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Close message' }))
  expect(screen.queryByRole('status')).toBeNull()
  unmount()

  // Only news is shown again.
  show([photo('IMG_8'), photo('IMG_7')])
  expect(screen.getByText(/IMG_8.jpg/)).toBeInTheDocument()
  expect(screen.queryByText(/IMG_7/)).toBeNull()
})

it('only bothers a project with its own photos', () => {
  const photos = [photo('mine', { projects: ['a'] }), photo('other', { projects: ['b'] })]
  const first = show(photos, '/projects/a')
  expect(screen.getByRole('status')).toHaveTextContent('1 photo damaged')
  expect(screen.queryByText(/other.jpg/)).toBeNull()
  first.unmount()
  for (const path of ['/projects/c', '/settings']) {
    const { container, unmount } = show(photos, path)
    expect(container).toBeEmptyDOMElement()
    unmount()
  }
})

it('waits until the import is over', () => {
  expect(show([photo('a')], '/library', { waiting: 3 }).container).toBeEmptyDOMElement()
})

it.each([
  [['TOO_LARGE'], '1 file cannot be shown', false],
  [['TOO_LARGE', 'MAC_FILE'], '2 files cannot be shown', false],
  [['NOT_A_PHOTO'], '1 file cannot be shown', true],
  [['EMPTY_FILE', 'INCOMPLETE_FILE'], '2 photos damaged', true],
  [['EMPTY_FILE', 'TOO_LARGE', 'MAC_FILE'], '1 photo damaged, 2 files cannot be shown', true],
])('only calls those damaged that are: %s', (codes, title, keepCard) => {
  show(codes.map((code) => photo(code, { warnings: ['DERIVATIVES_FAILED', code] })))
  const news = screen.getByRole('status')
  expect(within(news).getByText(title)).toBeInTheDocument()
  expect(Boolean(within(news).queryByText(/memory card/))).toBe(keepCard)
  fireEvent.click(screen.getByRole('button', { name: 'What is wrong?' }))
  const dialog = screen.getByRole('dialog', { name: title })
  expect(Boolean(within(dialog).queryByText(/memory card or computer/))).toBe(keepCard)
})

it('says what is wrong with each photo and lets the server try again', async () => {
  vi.mocked(reprocessAsset).mockResolvedValue({} as Awaited<ReturnType<typeof reprocessAsset>>)
  show([
    photo('empty', { warnings: ['DERIVATIVES_FAILED', 'EMPTY_FILE'] }),
    photo('notes', { warnings: ['DERIVATIVES_FAILED', 'NOT_A_PHOTO'] }),
    photo('._mac', { warnings: ['DERIVATIVES_FAILED', 'MAC_FILE'] }),
    photo('huge', { warnings: ['DERIVATIVES_FAILED', 'TOO_LARGE'] }),
    photo('half', { warnings: ['INCOMPLETE_FILE'] }),
    photo('failed', { warnings: [] }),
  ])
  expect(screen.getByText(/and 3 more/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'What is wrong?' }))
  const dialog = within(screen.getByRole('dialog'))
  const reasons = dialog.getAllByRole('listitem').map((item) => item.textContent)
  expect(reasons[0]).toContain('The file is empty.')
  expect(reasons[1]).toContain('no photo or video')
  expect(reasons[2]).toContain('macOS')
  expect(reasons[3]).toContain('The file is not damaged.')
  expect(reasons[4]).toContain('ends too early')
  expect(reasons[4]).not.toContain('could not be read')
  expect(reasons[5]).toContain('could not be read')

  await act(async () => fireEvent.click(dialog.getByRole('button', { name: 'Try all again' })))
  expect(vi.mocked(reprocessAsset).mock.calls.map(([id]) => id)).toHaveLength(6)
  expect(screen.queryByRole('dialog')).toBeNull()
})
