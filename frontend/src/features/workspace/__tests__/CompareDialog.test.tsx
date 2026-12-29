import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CompareDialog } from '../components/CompareDialog'
import { createDefaultQuickFixState } from '../quickFixState'
import { fetchPhotoPart } from '../../../shared/api/assets'
import type { Photo } from '../types'

vi.mock('../../../shared/api/assets', async (original) => ({
  ...(await original<object>()),
  fetchPhotoPart: vi.fn(),
}))

const photo = (id: string, values: Partial<Photo> = {}) =>
  ({
    id,
    name: `${id}.jpg`,
    rating: 0,
    picked: false,
    rejected: false,
    previewSrc: `/${id}.jpg`,
    thumbSrc: `/${id}-small.jpg`,
    pixelWidth: 2000,
    aspectRatio: 1,
    ...values,
  }) as Photo

const onChange = vi.fn()
const onRemove = vi.fn()
const onClose = vi.fn()

function show(photos: Photo[]) {
  return render(
    <CompareDialog
      photos={photos}
      adjustments={new Map()}
      onChange={onChange}
      onRemove={onRemove}
      onClose={onClose}
    />
  )
}
const pane = (id: string) => within(screen.getByRole('region', { name: `${id}.jpg` }))
const zoomOf = (id: string) =>
  pane(id).getByAltText(`${id}.jpg`).parentElement!.style.transform.split(' ').pop()

describe('CompareDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  })

  it('magnifies all photos together', () => {
    show([photo('a'), photo('b')])
    const dialog = screen.getByRole('dialog', { name: 'Compare photos' })
    fireEvent.keyDown(dialog, { key: '+' })
    expect(zoomOf('a')).toBe('scale(1.5)')
    expect(zoomOf('b')).toBe('scale(1.5)')
    fireEvent.click(screen.getByRole('button', { name: '1.5×, Fit the photos' }))
    expect(zoomOf('b')).toBe('scale(1)')
  })

  it('changes only the photo of the control', () => {
    show([photo('a', { rating: 3 }), photo('b', { rejected: true })])
    fireEvent.click(pane('b').getByRole('button', { name: 'Reject' }))
    expect(onChange).toHaveBeenLastCalledWith('b', { rejected: false })
    fireEvent.click(pane('a').getByRole('button', { name: 'Rate 3 stars' }))
    expect(onChange).toHaveBeenLastCalledWith('a', { rating: 0 })
    fireEvent.click(pane('a').getByRole('button', { name: /out of the comparison/ }))
    expect(onRemove).toHaveBeenCalledExactlyOnceWith('a')
  })

  it('has the stars in a narrow column as well', () => {
    show([photo('a'), photo('b')])
    expect(pane('a').getByRole('group', { name: 'Rating' })).not.toHaveClass('hidden')
  })

  it('keeps its keys from the project behind it', () => {
    const behind = vi.fn()
    window.addEventListener('keydown', behind)
    show([photo('a'), photo('b')])
    const dialog = screen.getByRole('dialog', { name: 'Compare photos' })
    fireEvent.keyDown(dialog, { key: 'Delete' })
    fireEvent.keyDown(dialog, { key: 'Escape' })
    window.removeEventListener('keydown', behind)
    expect(behind).not.toHaveBeenCalled()
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('shows a cropped photo in its new shape', async () => {
    vi.mocked(fetchPhotoPart).mockResolvedValue(new Blob())
    URL.createObjectURL = vi.fn(() => 'blob:part')
    URL.revokeObjectURL = vi.fn()
    // What the server renders is upright, the preview is not.
    vi.stubGlobal(
      'Image',
      class {
        naturalWidth = 200
        naturalHeight = 400
        decode = () => Promise.resolve()
      }
    )
    const edits = createDefaultQuickFixState()
    edits.crop.rotation = 4
    render(
      <CompareDialog
        photos={[photo('a', { hasEdits: true, aspectRatio: 1.5 }), photo('b')]}
        adjustments={new Map([['a', edits]])}
        onChange={onChange}
        onRemove={onRemove}
        onClose={onClose}
      />
    )
    const preview = pane('a').getByAltText('a.jpg')
    Object.defineProperties(preview, {
      naturalWidth: { value: 256 },
      naturalHeight: { value: 171 },
    })
    fireEvent.load(preview)
    await waitFor(() =>
      expect(preview.parentElement).toHaveStyle({ width: '200px', height: '400px' })
    )
    // It is smaller than the preview now, but still needs its edits.
    expect(await pane('a').findByTestId('sharp-part')).toHaveStyle({
      width: '200px',
      height: '400px',
    })
    vi.unstubAllGlobals()
  })
})
