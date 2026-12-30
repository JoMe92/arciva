import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import de from '../../../locales/de'
import { setTexts } from '../../../shared/i18n'
import { setAgentOpen, usePageContext, useTellAgent } from '../../agent/agentStore'
import { AI_KEY } from '../../ai/useAi'
import { CompareDialog } from '../components/CompareDialog'
import { DetailView } from '../components/Views'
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
const client = new QueryClient()
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
)

function show(photos: Photo[]) {
  return render(
    <CompareDialog
      photos={photos}
      adjustments={new Map()}
      onChange={onChange}
      onRemove={onRemove}
      onClose={onClose}
    />,
    { wrapper }
  )
}
const pane = (id: string) => within(screen.getByRole('region', { name: `${id}.jpg` }))
const zoomOf = (id: string) =>
  pane(id).getByAltText(`${id}.jpg`).parentElement!.style.transform.split(' ').pop()

describe('CompareDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    client.setQueryData(AI_KEY, { installed: true, enabled: false })
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400)
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400)
  })

  afterEach(() => {
    act(() => setAgentOpen(false))
    setTexts({})
    vi.unstubAllGlobals()
  })

  it.each([
    { width: 390, language: 'de', name: 'Assistent', label: '3 verglichene Fotos' },
    { width: 1440, language: 'en', name: 'Assistant', label: '3 compared photos' },
  ])('opens the assistant for the comparison at $width px', ({ width, language, name, label }) => {
    vi.stubGlobal('innerWidth', width)
    if (language === 'de') setTexts(de.texts)
    client.setQueryData(AI_KEY, { installed: true, enabled: true })
    const { result } = renderHook(() => {
      useTellAgent({ project_id: 'p', photo_id: 'behind', selected: ['behind'] })
      return usePageContext()
    })
    const comparison = show([photo('a'), photo('local', { onPhone: true }), photo('b')])
    const dialog = screen.getByRole('dialog')
    const button = within(dialog).getByRole('button', { name, expanded: false })
    expect(button).toBeVisible()
    if (width === 1440) expect(button).toHaveTextContent(name)
    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(dialog).toHaveAttribute('aria-modal', 'false')
    expect(result.current).toEqual({ project_id: 'p', selected: ['a', 'b'], label })
    comparison.unmount()
    expect(result.current.photo_id).toBe('behind')
  })

  it('offers neither chat nor setup over the photos when AI is installed but off', () => {
    show([photo('a'), photo('b')])
    expect(screen.queryByRole('button', { name: /assistant/i })).toBeNull()
  })

  it('uses the working gray in project detail until only the photo is shown', () => {
    const items = [photo('a')]
    const detail = (photoOnly: boolean) => (
      <DetailView
        items={items}
        index={0}
        setIndex={vi.fn()}
        showFilmstrip={false}
        photoOnly={photoOnly}
      />
    )
    const { rerender } = render(detail(false))
    const picture = () => screen.getByRole('img', { name: 'a.jpg' })
    expect(picture().closest('.bg-photo-ground')).not.toBeNull()
    rerender(detail(true))
    expect(picture().closest('.bg-photo-fullscreen')).not.toBeNull()
    expect(picture().closest('.bg-photo-ground')).toBeNull()
  })

  it('dims only the rejected picture, leaving the ground and controls unchanged', () => {
    show([photo('a'), photo('b', { rejected: true })])
    for (const id of ['a', 'b']) {
      const area = pane(id).getByTestId('photo-area')
      expect(area).toHaveClass('bg-photo-ground')
      expect(area.closest('.opacity-35')).toBeNull()
      expect(pane(id).getByRole('group', { name: 'Rating' }).closest('.bg-photo-ground')).toBeNull()
      expect(pane(id).getByRole('button', { name: /out of the comparison/ })).toHaveClass(
        'icon-button--photo'
      )
    }
    expect(screen.getByRole('dialog')).toHaveClass('bg-photo-backdrop', 'text-on-photo')
    expect(pane('b').getByAltText('b.jpg').closest('.opacity-35')).not.toBeNull()
    expect(pane('a').getByAltText('a.jpg').closest('.opacity-35')).toBeNull()
  })

  it('magnifies all photos together by the same step with keys and buttons', () => {
    show([photo('a'), photo('b')])
    const dialog = screen.getByRole('dialog', { name: 'Compare photos' })
    fireEvent.keyDown(dialog, { key: '+' })
    expect(zoomOf('a')).toBe('scale(1.2)')
    expect(zoomOf('b')).toBe('scale(1.2)')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }))
    expect(zoomOf('a')).toBe('scale(1)')
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(zoomOf('a')).toBe('scale(1.2)')
    expect(zoomOf('b')).toBe('scale(1.2)')
    fireEvent.click(screen.getByRole('button', { name: '1.2×, Fit the photos' }))
    expect(zoomOf('b')).toBe('scale(1)')
  })

  it.each([2, 3, 4])('puts one zoom group on the bottom right photo of %i', (count) => {
    const ids = ['a', 'b', 'c', 'd'].slice(0, count)
    const last = ids[count - 1]
    show(ids.map((id) => photo(id, { rejected: id === last })))
    const controls = screen.getByRole('group', { name: 'Zoom' })
    expect(controls.closest('.absolute')).toHaveClass('bottom-3', 'right-3')
    expect(controls.closest('.opacity-35')).toBeNull()
    const area = pane(last).getByTestId('photo-area').closest('.relative')
    expect(area).toContainElement(controls)
  })

  it('keeps the shared fit action available on a phone', () => {
    vi.stubGlobal('innerWidth', 390)
    try {
      show([photo('a'), photo('b')])
      fireEvent.keyDown(screen.getByRole('dialog'), { key: '+' })
      fireEvent.click(screen.getByRole('button', { name: /Fit the photos/ }))
      expect(zoomOf('a')).toBe('scale(1)')
      expect(zoomOf('b')).toBe('scale(1)')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('has one set of zoom buttons for the whole comparison on a phone', ({ onTestFinished }) => {
    vi.stubGlobal('innerWidth', 360)
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    show([photo('a'), photo('b')])
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    press('Zoom in')
    expect(zoomOf('a')).toBe('scale(1.2)')
    expect(zoomOf('b')).toBe('scale(1.2)')
    press('Zoom out')
    expect(zoomOf('a')).toBe('scale(1)')
    expect(zoomOf('b')).toBe('scale(1)')
    press('Zoom in')
    press('1.2×, Fit the photos')
    expect(zoomOf('a')).toBe('scale(1)')
    expect(zoomOf('b')).toBe('scale(1)')
  })

  it.each([360, 1440])('moves the zoomed comparison together without dragging at %i', (width) => {
    vi.stubGlobal('innerWidth', width)
    show([photo('a'), photo('b'), photo('c'), photo('d')])
    const shift = (id: string) => pane(id).getByAltText(`${id}.jpg`).parentElement!.style.transform
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }))
    const pan = screen.getByRole('button', { name: 'Move the view' })
    fireEvent.click(pan)
    fireEvent.click(screen.getByRole('button', { name: 'Look right' }))
    for (const id of ['a', 'b', 'c', 'd']) expect(shift(id)).toContain('translate3d(-40px, 0px, 0)')
    fireEvent.keyDown(pan, { key: 'ArrowDown' })
    expect(shift('d')).toContain('translate3d(-40px, -40px, 0)')
    fireEvent.keyDown(pan, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    expect(pan).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: /Fit the photos/ }))
    expect(screen.queryByRole('button', { name: 'Move the view' })).toBeNull()
  })

  it('changes only the photo of the control', () => {
    show([photo('a', { rating: 3 }), photo('b', { rejected: true })])
    expect(pane('a').getByRole('button', { name: 'Pick' })).toHaveTextContent('Pick')
    expect(pane('b').getByRole('button', { name: 'Reject' })).toHaveTextContent('Reject')
    fireEvent.click(pane('b').getByRole('button', { name: 'Reject' }))
    expect(onChange).toHaveBeenLastCalledWith('b', { rejected: false })
    fireEvent.click(pane('a').getByRole('button', { name: 'Rate 3 stars' }))
    expect(onChange).toHaveBeenLastCalledWith('a', { rating: 0 })
    fireEvent.click(pane('a').getByRole('button', { name: /out of the comparison/ }))
    expect(onRemove).toHaveBeenCalledExactlyOnceWith('a')
  })

  it.each([
    { remove: 'b', next: 'c', width: 360 },
    { remove: 'c', next: 'b', width: 1440 },
  ])('keeps keyboard control after removing $remove at $width px', ({ remove, next, width }) => {
    vi.stubGlobal('innerWidth', width)
    const items = ['a', 'b', 'c'].map((id) => photo(id))
    const { rerender } = show(items)
    const button = pane(remove).getByRole('button', { name: /out of the comparison/ })
    button.focus()
    fireEvent.click(button)
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(remove)
    rerender(
      <CompareDialog
        photos={items.filter((item) => item.id !== remove)}
        adjustments={new Map()}
        onChange={onChange}
        onRemove={onRemove}
        onClose={onClose}
      />
    )
    expect(screen.getByRole('region', { name: next + '.jpg' })).toContainElement(
      document.activeElement as HTMLElement
    )
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('wraps the stars without shrinking their touch targets for four photos', () => {
    const ids = ['a', 'b', 'c', 'd']
    show(ids.map((id) => photo(id)))
    for (const id of ids) {
      const rating = pane(id).getByRole('group', { name: 'Rating' })
      expect(rating).toHaveClass('flex-wrap')
      const stars = within(rating).getAllByRole('button')
      expect(stars).toHaveLength(5)
      for (const star of stars) expect(star).toHaveClass('size-rating', 'shrink-0')
      fireEvent.click(stars[4])
      expect(onChange).toHaveBeenLastCalledWith(id, { rating: 5 })
    }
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
      />,
      { wrapper }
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
  })
})
