import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CompareDialog } from '../components/CompareDialog'
import type { Photo } from '../types'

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
      adjustments={{}}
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
    fireEvent.click(screen.getByRole('button', { name: 'Fit the photos' }))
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
})
