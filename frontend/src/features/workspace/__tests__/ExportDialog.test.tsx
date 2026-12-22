import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ExportDialog } from '../ExportDialog'
import { exportSelectedPhotos } from '../../../shared/api/exports'
import type { Photo } from '../types'

vi.mock('../../../shared/api/exports', () => ({ exportSelectedPhotos: vi.fn() }))
vi.mock('../../../shared/downloads', () => ({ triggerBrowserDownload: vi.fn() }))

const photo = (id: string) => ({ id, name: `${id}.jpg`, type: 'JPEG' }) as unknown as Photo
const share = vi.fn()

function open(photos: Photo[], everything = false) {
  return render(
    <ExportDialog
      isOpen
      photos={photos}
      everything={everything}
      projectId="project"
      onClose={() => {}}
    />
  )
}

describe('ExportDialog', () => {
  beforeEach(() => {
    share.mockReset().mockResolvedValue(undefined)
    vi.mocked(exportSelectedPhotos).mockResolvedValue({
      jobId: 'job',
      status: 'completed',
      exported: 1,
      downloadUrl: 'data:,',
      downloadFilename: 'a.jpg',
      image: new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
    })
    Object.assign(navigator, { canShare: () => true, share })
  })
  afterEach(cleanup)

  it('names what will be exported', () => {
    open([photo('a'), photo('b')], true)
    expect(screen.getByRole('dialog', { name: 'Export all photos' })).toBeTruthy()
    expect(screen.getByText('2 photos shown')).toBeTruthy()
    expect(screen.getByText(/one ZIP archive/)).toBeTruthy()
  })

  it('shares a single exported photo', async () => {
    open([photo('a')])
    expect(screen.getByText(/as an image file/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Export images' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Share or save to photos' }))
    await waitFor(() => expect(share).toHaveBeenCalledOnce())
    expect(share.mock.calls[0][0].files[0].name).toBe('a.jpg')
  })

  it('offers only the download if the device cannot share', async () => {
    Object.assign(navigator, { canShare: () => false })
    open([photo('a')])
    fireEvent.click(screen.getByRole('button', { name: 'Export images' }))
    expect(await screen.findByRole('button', { name: 'Download again' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Share/ })).toBeNull()
  })

  it('keeps running when more photos arrive', async () => {
    vi.mocked(exportSelectedPhotos).mockReturnValue(new Promise(() => {}))
    const view = open([photo('a')], true)
    fireEvent.click(screen.getByRole('button', { name: 'Export images' }))
    view.rerender(
      <ExportDialog
        isOpen
        photos={[photo('a'), photo('b')]}
        everything
        projectId="project"
        onClose={() => {}}
      />
    )
    expect(await screen.findByText('Exporting photos…')).toBeTruthy()
    expect(screen.getByText('Photo 0 of 1')).toBeTruthy()
  })
})
