import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SocialMediaExportModal } from '../modals/SocialMediaExportModal'
import type { Photo } from '../types'

vi.mock('../worker/client', () => ({ renderPhoto: vi.fn() }))
const download = vi.hoisted(() => vi.fn())
vi.mock('../../../shared/downloads', () => ({ triggerBrowserDownload: download }))

const touch = (share: Navigator['share'], canShare: Navigator['canShare'] = () => true) => {
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { share, canShare }))
}

const close = vi.fn()
const drawImage = vi.fn()
const photos = (count: number) =>
  Array.from(
    { length: count },
    (_, index) =>
      ({ id: `p${index}`, name: `hill-${index}.jpg`, previewSrc: `/p${index}` }) as Photo
  )
const open = (count: number) =>
  render(<SocialMediaExportModal photos={photos(count)} adjustments={{}} onClose={vi.fn()} />)
const button = async (name: string) => {
  const found = await screen.findByRole('button', { name })
  await waitFor(() => expect(found).toBeEnabled())
  return found
}
const names = () => download.mock.calls.map(([, name]) => name)

describe('SocialMediaExportModal', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    URL.createObjectURL = vi.fn(() => 'blob:image')
    URL.revokeObjectURL = vi.fn()
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, blob: async () => new Blob() }))
    )
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 300, height: 200, close }))
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      fillRect: vi.fn(),
      drawImage,
    } as unknown as null)
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) =>
      done(new Blob(['x'], { type: 'image/jpeg' }))
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('makes one image of one photo', async () => {
    open(1)
    fireEvent.click(await button('Download'))
    await waitFor(() => expect(names()).toEqual(['hill-0-portrait.jpg']))
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('makes an image for each photo, in their order', async () => {
    const { unmount } = open(3)
    await button('Download 3 images')
    expect(screen.getByRole('img', { name: /hill-0/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Previous photo' })).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }))
    expect(screen.getByRole('img', { name: /hill-1/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Square/ }))
    fireEvent.click(await button('Download 3 images'))
    await waitFor(() =>
      expect(names()).toEqual(['1-hill-0-square.jpg', '2-hill-1-square.jpg', '3-hill-2-square.jpg'])
    )
    unmount()
    // Two for the preview and three for the files.
    expect(close).toHaveBeenCalledTimes(5)
  })

  it('fills the format with the section the user has chosen for each photo', async () => {
    open(2)
    const save = await button('Download 2 images')
    expect(screen.getByText('300 × 375 px')).toBeInTheDocument()
    expect(screen.queryByRole('slider', { name: 'Section' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Fill' }))
    expect(screen.getByText('160 × 200 px')).toBeInTheDocument()
    fireEvent.change(screen.getByRole('slider', { name: 'Section' }), { target: { value: '100' } })
    expect(drawImage.mock.lastCall?.slice(1, 5)).toEqual([140, 0, 160, 200])
    drawImage.mockClear()
    fireEvent.click(save)
    await waitFor(() => expect(names()).toHaveLength(2))
    const kept = drawImage.mock.calls.map((call) => call[1])
    expect(kept).toEqual([140, 70])
  })

  it('puts all photos into one image', async () => {
    open(4)
    await button('Download 4 images')
    fireEvent.click(screen.getByRole('radio', { name: 'All in one image' }))
    expect(screen.getByRole('slider', { name: 'Border' })).toHaveAttribute('aria-valuetext', '4%')
    const save = await button('Download')
    expect(screen.getByRole('img', { name: /4 photos in one image/ })).toBeInTheDocument()
    expect(drawImage.mock.calls.slice(-4).every((call) => call.length === 5)).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: 'Fill' }))
    expect(drawImage.mock.calls.slice(-4).every((call) => call.length === 9)).toBe(true)
    fireEvent.click(save)
    await waitFor(() => expect(names()).toEqual(['hill-0-collage-portrait.jpg']))
  })

  it('offers no image of too many photos', async () => {
    open(10)
    await button('Download 10 images')
    expect(screen.getByRole('radio', { name: 'All in one image' })).toBeDisabled()
    expect(screen.getByText('Up to 9 photos fit into one image.')).toBeInTheDocument()
  })

  it.each(['single', 'series', 'collage'])(
    'keeps the %s export for retry or an explicit download',
    async (mode) => {
      const share = vi.fn().mockRejectedValue(new Error('private details'))
      touch(share)
      open(mode === 'single' ? 1 : 2)
      if (mode === 'series') fireEvent.click(await button('Create 2 images'))
      if (mode === 'collage')
        fireEvent.click(screen.getByRole('radio', { name: 'All in one image' }))
      const send = await button('Share or save')
      await act(async () => {
        fireEvent.click(send)
      })
      expect(download).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(/could not share/i)
      expect(screen.getByRole('img')).toBeVisible()
      const files: File[] = share.mock.calls[0][0].files
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      })
      expect(share.mock.calls[1][0].files).toBe(files)
      expect(download).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Download' }))
      expect(names()).toEqual(files.map((file) => file.name))
      expect(screen.queryByRole('alert')).toBeNull()
    }
  )

  it('keeps cancellation quiet and drops a failed share when the settings change', async () => {
    const share = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('', 'AbortError'))
      .mockRejectedValueOnce(new Error())
    touch(share)
    open(1)
    const send = await button('Share or save')
    await act(async () => {
      fireEvent.click(send)
    })
    expect(screen.queryByRole('alert')).toBeNull()
    await act(async () => {
      fireEvent.click(send)
    })
    expect(screen.getByRole('alert')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: /Square/ }))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Download' })).toBeNull()
    expect(download).not.toHaveBeenCalled()
  })

  it('offers a download if the phone can share one image but not a series', async () => {
    const share = vi.fn()
    touch(share, (data) => data?.files?.length === 1)
    open(2)
    fireEvent.click(await button('Create 2 images'))
    const save = await button('Download')
    expect(download).not.toHaveBeenCalled()
    fireEvent.click(save)
    expect(names()).toEqual(['1-hill-0-portrait.jpg', '2-hill-1-portrait.jpg'])
    expect(share).not.toHaveBeenCalled()
  })

  it('shares a series with a second tap, because making it takes too long', async () => {
    const share = vi.fn(async () => {})
    touch(share)
    open(2)
    fireEvent.click(await button('Create 2 images'))
    fireEvent.click(await button('Share or save'))
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1))
    expect((share.mock.calls as unknown as [{ files: File[] }][])[0][0].files).toHaveLength(2)
    expect(download).not.toHaveBeenCalled()

    // Other settings need new images.
    fireEvent.change(screen.getByRole('slider', { name: 'Border' }), { target: { value: '60' } })
    expect(screen.getByRole('button', { name: 'Create 2 images' })).toBeInTheDocument()
  })
})
