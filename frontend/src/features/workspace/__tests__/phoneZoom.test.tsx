import type { ComponentProps } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ZoomablePhoto from '../../hub/components/ZoomablePhoto'
import { noteMobileData, resetMobileData } from '../../../shared/mobileData'
import { DetailView } from '../components/Views'
import { createDefaultQuickFixState } from '../quickFixState'
import type { Photo } from '../types'

vi.mock('../worker/useQuickFixRenderer', () => ({
  useQuickFixRenderer: () => ({ rendered: null, error: null }),
}))

const photo = {
  id: 'local-1',
  name: 'one.jpg',
  type: 'JPEG',
  onPhone: true,
  previewSrc: '/_phone/library/local-1?size=2048',
  status: 'READY',
} as Photo
const size = { width: 4000, height: 3000 }
const library = (adjustments: object | null = null) => (
  <ZoomablePhoto
    assetId={photo.id}
    name={photo.name}
    onPhone
    preview={photo.previewSrc}
    {...size}
    adjustments={adjustments}
    view={{ zoom: 6, x: 0, y: 0 }}
    controls={false}
  />
)
const project = (
  edited = false,
  onZoomChange?: ComponentProps<typeof DetailView>['onZoomChange']
) => {
  const state = createDefaultQuickFixState()
  if (edited) state.exposure.exposure = 0.3
  return (
    <DetailView
      items={[photo]}
      index={0}
      setIndex={vi.fn()}
      showFilmstrip={false}
      zoom={6}
      onZoomChange={onZoomChange}
      compact
      assetDimensions={size}
      quickFixState={state}
    />
  )
}
const load = () => {
  const preview = screen.getByAltText(photo.name)
  Object.defineProperties(preview, {
    naturalWidth: { value: 2048 },
    naturalHeight: { value: 1536 },
  })
  fireEvent.load(preview)
  return preview
}
const settle = () => act(() => vi.advanceTimersByTimeAsync(500))
const request = vi.fn<typeof fetch>()
const jpeg = () => new Response('jpeg', { headers: { 'Content-Type': 'image/jpeg' } })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('Capacitor', { isNativePlatform: () => true, plugins: ['ArcivaLibrary'] })
  vi.stubGlobal('fetch', request.mockReset().mockResolvedValue(jpeg()))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe: (element: Element) => void
      constructor(measure: (entries: { contentRect: DOMRect }[]) => void) {
        this.observe = (element) => measure([{ contentRect: element.getBoundingClientRect() }])
      }
      disconnect() {}
    }
  )
  vi.stubGlobal('devicePixelRatio', 2)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(844)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
    new DOMRect(0, 0, 390, 844)
  )
  vi.stubGlobal(
    'URL',
    class extends URL {
      static createObjectURL = () => 'blob:region'
      static revokeObjectURL = vi.fn()
    }
  )
  vi.stubGlobal(
    'Image',
    class {
      naturalWidth = 900
      naturalHeight = 1800
      decode = () => Promise.resolve()
    }
  )
})
afterEach(() => {
  cleanup()
  resetMobileData()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('only handles zoom keys outside menus and fields', () => {
  const zoom = vi.fn()
  render(project(false, zoom))
  const menu = render(<div role="menu" />)
  fireEvent.keyDown(document.body, { key: 'z' })
  menu.unmount()
  const input = render(<input />).getByRole('textbox')
  fireEvent.keyDown(input, { key: '-' })
  fireEvent.keyDown(document.body, { key: 'ArrowRight' })
  expect(zoom).not.toHaveBeenCalled()
  expect(fireEvent.keyDown(document.body, { key: 'z' })).toBe(false)
  expect(zoom).toHaveBeenCalledOnce()
})

it.each(['library', 'project'])(
  'zooms locally in the %s while saving mobile data',
  async (where) => {
    noteMobileData({
      network: 'metered',
      saver: true,
      choice: 'lists',
      limitBytes: 0,
      state: 'saving',
      reason: 'metered',
      used: { total: 0, pictures: 0, uploads: 0 },
      allowed: null,
    })
    const { rerender } = render(where === 'project' ? project() : library())
    const preview = load()
    expect(request).not.toHaveBeenCalled()
    await settle()
    expect(request).toHaveBeenCalledOnce()
    expect(request.mock.calls[0][0]).toMatch(/^\/_phone\/library\/region\/local-1\?part=.*,4000$/)
    expect(preview).toBeInTheDocument()
    expect(screen.getByTestId('sharp-part')).toHaveAttribute('src', 'blob:region')
    rerender(where === 'project' ? project(true) : library({ crop: { rotation: 90 } }))
    expect(screen.queryByTestId('sharp-part')).toBeNull()
    await settle()
    expect(request).toHaveBeenCalledOnce()
  }
)

it('keeps the preview when a permission disappears and never tries the server', async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 403 }))
  render(library())
  const preview = load()
  await settle()
  expect(request).toHaveBeenCalledOnce()
  expect(request.mock.calls[0][0]).toMatch(/^\/_phone\//)
  expect(preview).toBeInTheDocument()
  expect(screen.queryByTestId('sharp-part')).toBeNull()
})

it('drops an in-flight local crop when an edit starts before the worker has drawn it', async () => {
  let finish!: (response: Response) => void
  request.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
  const { rerender } = render(project())
  load()
  await settle()
  const signal = request.mock.calls[0][1]?.signal
  rerender(project(true))
  expect(signal?.aborted).toBe(true)
  await act(async () => finish(jpeg()))
  await settle()
  expect(screen.queryByTestId('sharp-part')).toBeNull()
  expect(request).toHaveBeenCalledOnce()
})
