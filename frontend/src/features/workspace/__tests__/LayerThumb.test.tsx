import { render } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { LayerThumb } from '../components/LayerThumb'
import { createMaskPart } from '../layers/layerState'
import type { MaskPart } from '../layers/types'
import { cloneQuickFixState, quickFixStateFromApi } from '../quickFixState'
import { renderLayerMask } from '../worker/client'

// Keep the job in flight to check which changes cancel it.
vi.mock('../worker/client', () => ({ renderLayerMask: vi.fn(() => new Promise(() => {})) }))
const renderMask = vi.mocked(renderLayerMask)
const source = { assetId: 'a', url: '/photo' }
const photo = (mask: MaskPart[]) =>
  quickFixStateFromApi({
    layers: [
      { id: 'one', mask: [createMaskPart('radial')] },
      { id: 'two', mask, adjustments: { exposure: { exposure: 1 } } },
    ],
    lut: { externalId: 'some-table' },
  })!

beforeEach(() => {
  renderMask.mockClear()
})

it('sends one mask to the renderer and keeps its picture through a move or a change of strength', () => {
  const state = photo([createMaskPart('linear')])
  const { rerender } = render(<LayerThumb source={source} state={state} index={1} />)
  const [, adjustments, index, signal] = renderMask.mock.calls[0]
  expect(index).toBe(0)
  expect(adjustments).toEqual({ layers: [{ mask: state.layers[1].mask }] })

  const moved = cloneQuickFixState(state)
  moved.layers.reverse()
  Object.assign(moved.layers[0], { opacity: 0.3, enabled: false, name: 'Sky' })
  moved.detail.denoiseLuminance = 0.5
  rerender(<LayerThumb source={source} state={moved} index={0} />)
  expect(renderMask).toHaveBeenCalledTimes(1)
  expect(signal.aborted).toBe(false)

  const cropped = cloneQuickFixState(moved)
  cropped.crop.rotation = 5
  rerender(<LayerThumb source={source} state={cropped} index={0} />)
  expect(signal.aborted).toBe(true)
  expect(renderMask).toHaveBeenCalledTimes(2)
  expect(renderMask.mock.lastCall![1]).toMatchObject({ crop: { rotation: 5 } })
})

it.each(['luma', 'color'] as const)('updates a %s mask when the pixels it reads change', (type) => {
  const state = photo([createMaskPart(type)])
  const { rerender } = render(<LayerThumb source={source} state={state} index={1} />)
  const denoised = cloneQuickFixState(state)
  denoised.detail.denoiseColor = 0.5
  rerender(<LayerThumb source={source} state={denoised} index={1} />)
  expect(renderMask).toHaveBeenCalledTimes(2)
  expect(renderMask.mock.lastCall![1]).toMatchObject({ denoise: { color: 0.5 } })

  const film = quickFixStateFromApi({
    film: { kind: 'bw', black: [1, 1, 1], white: [0, 0, 0] },
  })!.film
  rerender(<LayerThumb source={source} state={{ ...denoised, film }} index={1} />)
  expect(renderMask).toHaveBeenCalledTimes(3)
  expect(renderMask.mock.lastCall![1]).toMatchObject({ film: { kind: 'bw' } })
})

it('skips whole layers and brushes that have yet to paint, also with a tone limit', () => {
  const { rerender } = render(<LayerThumb source={source} state={photo([])} index={1} />)
  const waiting = photo([createMaskPart('brush'), { ...createMaskPart('luma'), op: 'intersect' }])
  rerender(<LayerThumb source={source} state={waiting} index={1} />)
  expect(renderMask).not.toHaveBeenCalled()

  const inverted = photo([{ ...createMaskPart('brush'), invert: true }])
  rerender(<LayerThumb source={source} state={inverted} index={1} />)
  expect(renderMask).toHaveBeenCalledTimes(1)
})
