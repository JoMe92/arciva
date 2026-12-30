import { act, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { LookPreview } from '../components/LookPreview'
import { createDefaultQuickFixState, createLayerLook } from '../quickFixState'
import { useThumbRender } from '../worker/useThumbRender'

vi.mock('../worker/useThumbRender', () => ({ useThumbRender: vi.fn(() => null) }))

const photo = { id: 'one', type: 'JPEG', thumbSrc: '/thumb', previewSrc: '/preview' } as const

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('waits for the tile to be in sight and releases the picture when it leaves', () => {
  let visible: (inSight: boolean) => void
  const disconnect = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(notify: (entries: { isIntersecting: boolean }[]) => void) {
        visible = (isIntersecting) => notify([{ isIntersecting }])
      }
      observe = vi.fn()
      disconnect = disconnect
    }
  )
  const state = vi.fn(createDefaultQuickFixState)
  const { container, unmount } = render(<LookPreview photo={photo} name="plain" state={state} />)
  expect(state).not.toHaveBeenCalled()
  expect(useThumbRender).not.toHaveBeenCalled()
  expect(container.querySelector('img')).toBeNull()
  act(() => visible(true))
  expect(state).toHaveBeenCalledOnce()
  expect(container.querySelector('img')).toHaveAttribute('src', '/thumb')
  act(() => visible(false))
  expect(container.querySelector('img')).toBeNull()
  unmount()
  expect(disconnect).toHaveBeenCalled()
})

it('shows only the layers of an effect, with their masks, order and opacity', () => {
  const state = createDefaultQuickFixState()
  state.crop.rotation = 15
  state.retouch = [{ type: 'patch', image: 'patch', rect: [0, 0, 1, 1], quarters: 0, opacity: 1 }]
  const look = createLayerLook()
  look.exposure.exposure = 0.25
  const base = { name: 'Light', enabled: true, opacity: 0.6, look }
  state.layers = [
    { ...base, id: 'one', mask: [] },
    { ...base, id: 'two', mask: [{ type: 'luma', min: 0.6, max: 1, feather: 0.2 }] },
  ]
  const props = { photo, name: 'soft', state }
  const { rerender } = render(<LookPreview {...props} />)
  const pixels = () => vi.mocked(useThumbRender).mock.calls.at(-1)?.[2]
  expect(pixels()).toBeNull()
  rerender(<LookPreview {...props} includeLayers />)
  expect(pixels()).toMatchObject({
    layers: [
      { id: 'one', opacity: 0.6, mask: [], adjustments: { exposure: { exposure: 0.25 } } },
      { id: 'two', mask: state.layers[1].mask },
    ],
  })
  expect(pixels()).not.toHaveProperty('retouch')
  expect(pixels()).not.toHaveProperty('crop')
})
