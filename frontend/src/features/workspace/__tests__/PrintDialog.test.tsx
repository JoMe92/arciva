import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PrintDialog } from '../PrintDialog'
import { FIRST_LAYOUT, pageOf } from '../printLayout'
import * as api from '../../../shared/api/exports'

vi.mock('../../../shared/api/exports', () => ({
  exportSelectedPhotos: vi.fn(),
  fetchExportedFile: vi.fn(),
}))

const photo = (id: string, aspectRatio = 1.5) => ({
  id,
  name: `${id}.jpg`,
  thumbSrc: `/${id}.jpg`,
  aspectRatio,
  hasEdits: false,
})
const onClose = vi.fn()
const open = (count = 3) =>
  render(
    <PrintDialog
      photos={Array.from({ length: count }, (_, index) => photo(`p${index}`))}
      projectId="project"
      onClose={onClose}
    />
  )
const create = () => screen.getByRole('button', { name: 'Create PDF' })

describe('PrintDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    URL.createObjectURL = vi.fn(() => 'blob:pdf')
    URL.revokeObjectURL = vi.fn()
    vi.mocked(api.exportSelectedPhotos).mockResolvedValue({
      url: '/x',
      filename: 'hills-print.pdf',
    })
    vi.mocked(api.fetchExportedFile).mockResolvedValue(new File(['%PDF'], 'hills-print.pdf'))
  })

  it('makes a PDF with the chosen layout, and remembers it', async () => {
    const { unmount } = open()
    expect(screen.getByText('3 pages')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Photos per page'), { target: { value: '2' } })
    expect(screen.getByText('2 pages')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Below each photo'), { target: { value: 'title' } })
    fireEvent.click(create())
    expect(await screen.findByRole('link', { name: 'Open PDF' })).toHaveAttribute(
      'href',
      'blob:pdf'
    )
    expect(vi.mocked(api.exportSelectedPhotos).mock.calls[0][0]).toMatchObject({
      projectId: 'project',
      photoIds: ['p0', 'p1', 'p2'],
      printPages: { ...FIRST_LAYOUT, perPage: 2, caption: 'title' },
    })
    unmount()
    open()
    expect(screen.getByLabelText('Photos per page')).toHaveValue('2')
  })

  it('shows why it failed, and lets the user try again', async () => {
    vi.mocked(api.exportSelectedPhotos).mockRejectedValue(new Error('Could not render p1.jpg'))
    open()
    fireEvent.click(create())
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not render p1.jpg')
    expect(create()).toBeEnabled()
  })

  it('refuses a layout without room for the photos', () => {
    open()
    fireEvent.change(screen.getByLabelText('Paper'), { target: { value: '10x15' } })
    fireEvent.change(screen.getByLabelText('Photos per page'), { target: { value: '20' } })
    fireEvent.change(screen.getByLabelText(/^Margin/), { target: { value: '30' } })
    expect(screen.getByRole('alert')).toHaveTextContent('There is no room')
    expect(create()).toBeDisabled()
  })

  it('turns a photo in the preview only if that uses the paper better', () => {
    open(1)
    const image = () => screen.getByRole('img', { name: 'The first page' }).querySelector('image')
    expect(image()?.getAttribute('transform')).toContain('rotate(-90)')
    fireEvent.change(screen.getByLabelText('Format'), { target: { value: 'landscape' } })
    expect(image()?.getAttribute('transform')).not.toContain('rotate')
  })

  it('leaves the margins and the space for captions free', () => {
    const { places } = pageOf({ ...FIRST_LAYOUT, perPage: 4, caption: 'name' })
    expect(places).toHaveLength(4)
    expect(places[3]).toEqual({ x: 107.5, y: 151, width: 92.5, height: 130 })
  })
})
