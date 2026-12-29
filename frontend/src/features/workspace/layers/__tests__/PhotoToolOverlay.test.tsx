import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createDefaultQuickFixState, createLayerLook } from '../../quickFixState'
import type { PhotoMap } from '../photoMap'
import { PhotoToolOverlay } from '../PhotoToolOverlay'
import { createMaskPart } from '../layerState'
import type { MaskPart, Repair } from '../types'
import type { LocalEdits } from '../useLocalEdits'

vi.mock('../MaskShade', () => ({ MaskShade: () => null }))

const map = {
  toFrame: (u: number, v: number) => [u, v],
  toPhoto: (x: number, y: number) => [x, y],
  longEdge: (width: number) => width,
  scale: [1, 1],
} as unknown as PhotoMap
const dust = (x: number, radius: number): Repair => ({
  type: 'heal',
  strokes: [{ points: [x, 0.5], radius, hardness: 0.7, opacity: 1, erase: false }],
  offset: [0.1, 0],
  opacity: 1,
  dust: true,
})

describe('marks of repairs', () => {
  const open = (type = 'dust', step: number | null = null) => {
    const local = {
      tool: { type },
      brush: { size: 0.5, softness: 0.5, opacity: 1 },
      step,
      changeStep: vi.fn(),
      layer: null,
      works: [],
      failure: null,
      outcome: null,
      selectStep: vi.fn(),
      addRepair: vi.fn(),
    }
    const touched = vi.fn()
    const state = {
      ...createDefaultQuickFixState(),
      retouch: [dust(0.2, 0.01), dust(0.6, 0.1), { ...dust(0.9, 0.01), dust: undefined }],
    }
    render(
      <div onPointerDown={touched}>
        <PhotoToolOverlay
          {...{ map, state }}
          width={400}
          height={300}
          adjustments={null}
          source={{ url: '/photo', assetId: 'a' }}
          local={local as unknown as LocalEdits}
          viewer={{ left: 0, top: 0, right: 400, bottom: 300 }}
          adjusting={false}
        />
      </div>
    )
    return { local, touched }
  }

  it.each(['dust', 'heal'])('offers at least 44 px for every mark with %s', (type) => {
    open(type)
    for (const name of ['Dust 1', 'Repair 3'])
      expect(screen.getByRole('button', { name })).toHaveStyle({ width: '44px', height: '44px' })
    if (type === 'dust')
      expect(screen.getByRole('button', { name: 'Dust 2' })).toHaveStyle({ width: '86px' })
  })

  it('moves the source of the chosen repair with the arrow keys', () => {
    const { local } = open('heal', 0)
    const source = screen.getByRole('button', { name: 'Move the source' })
    expect(source).toHaveStyle({ width: '44px', height: '44px' })
    source.focus()
    fireEvent.keyDown(source, { key: 'ArrowRight' })
    expect(local.changeStep).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ offset: [expect.closeTo(0.11), 0] }),
      true
    )
  })

  it('choose the repair, but only once the finger is lifted', () => {
    const { local } = open()
    const mark = screen.getByRole('button', { name: 'Dust 2' })
    fireEvent.pointerDown(mark, { pointerId: 1, pointerType: 'touch', isPrimary: true })
    expect(local.selectStep).not.toHaveBeenCalled()
    fireEvent.click(mark)
    expect(local.selectStep).toHaveBeenCalledWith(1)
  })

  it('leave two fingers to the photo, which zooms, and nothing is painted', () => {
    const { local, touched } = open()
    const area = screen.getByTestId('brush-area')
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Dust 2' }), {
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
    })
    fireEvent.pointerDown(area, { pointerId: 2, pointerType: 'touch', isPrimary: false })
    fireEvent.pointerUp(area, { pointerId: 2, pointerType: 'touch', isPrimary: false })
    expect(touched).toHaveBeenCalledTimes(2)
    expect(local.addRepair).not.toHaveBeenCalled()
  })
})

describe('work at the photo', () => {
  const stroke = { points: [0.5, 0.2, 0.6, 0.2], radius: 0.05, hardness: 1, opacity: 1 }
  const show = (values: object) => {
    const local = {
      tool: { type: 'remove' },
      removeBy: 'paint',
      brush: { size: 0.5, softness: 0.5, opacity: 1 },
      step: null,
      layer: null,
      works: [],
      failure: null,
      outcome: null,
      remove: vi.fn(),
      cancelWork: vi.fn(),
      forgetFailure: vi.fn(),
      ...values,
    }
    const touched = vi.fn()
    render(
      <div onPointerDown={touched}>
        <PhotoToolOverlay
          map={map}
          state={createDefaultQuickFixState()}
          width={400}
          height={300}
          adjustments={null}
          source={{ url: '/photo', assetId: 'a' }}
          local={local as unknown as LocalEdits}
          viewer={{ left: 0, top: 0, right: 400, bottom: 300 }}
          adjusting={false}
        />
      </div>
    )
    return { local, touched }
  }
  const work = {
    id: 1,
    title: 'Removing the object…',
    place: { stroke },
    since: null,
    loaded: null,
  }

  it('keeps the place marked and says beside it what happens, with "Cancel"', () => {
    const { local, touched } = show({ works: [work, { ...work, id: 2 }] })
    const places = screen.getByTestId('work-place')
    expect(places.querySelectorAll('mask')).toHaveLength(2)
    // Dark around white, so that it is seen on every photo (KEY-8).
    expect(places.querySelectorAll('g [stroke="black"]')).toHaveLength(2)
    // Only the one that runs pulses.
    expect(places.querySelectorAll('.work-place')).toHaveLength(1)
    expect(screen.getByRole('status')).toHaveTextContent(/^Removing the object…$/)
    expect(screen.getByText('1 more after this')).toBeInTheDocument()
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    fireEvent.pointerDown(cancel, { pointerId: 1, isPrimary: true })
    fireEvent.click(cancel)
    expect(local.cancelWork).toHaveBeenCalledOnce()
    // The message neither paints nor moves the photo.
    expect(touched).not.toHaveBeenCalled()
    expect(local.remove).not.toHaveBeenCalled()
  })

  it('gives the focus to the photo, and not to the top of the page, when it is cancelled', () => {
    show({ works: [work] })
    const cancel = screen.getByRole('button', { name: 'Cancel' })
    cancel.focus()
    fireEvent.click(cancel)
    expect(screen.getByRole('group', { name: 'Photo' })).toHaveFocus()
  })

  it('says what did not work, and offers it again', () => {
    const again = vi.fn()
    show({ failure: { message: 'Removing did not work.', place: { stroke }, again } })
    expect(screen.getByRole('alert')).toHaveTextContent('Removing did not work.')
    expect(screen.getByTestId('work-place').querySelector('.work-place')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(again).toHaveBeenCalledOnce()
  })

  it('announces the end', () => {
    show({ outcome: 'cancelled' })
    expect(screen.getByRole('status')).toHaveTextContent('Cancelled. The photo is as it was.')
  })

  it('announces the end also if the next one has the same words', () => {
    show({ outcome: 'cancelled', works: [work] })
    expect(screen.getByRole('status')).toHaveTextContent(
      'Cancelled. The photo is as it was. Removing the object…'
    )
  })
})

describe('what to do on the photo', () => {
  const show = (mask: MaskPart[], values: object = {}, enabled = true, preset = '') => {
    const layer = { id: 'l', name: 'l', enabled, opacity: 1, look: createLayerLook(), mask, preset }
    const local = {
      tool: { type: 'mask', part: 0 },
      brush: { size: 0.5, softness: 0.5, opacity: 1 },
      ...{ layer, points: [], works: [], step: null, failure: null, outcome: null },
      part: mask[0],
      limit: null,
      changeLayer: vi.fn(),
      pickObject: vi.fn(),
      paint: vi.fn(),
      ...values,
    }
    const shown = render(
      <PhotoToolOverlay
        map={map}
        state={{ ...createDefaultQuickFixState(), layers: [layer] }}
        width={400}
        height={300}
        adjustments={null}
        source={{ url: '/photo', assetId: 'a' }}
        local={local as unknown as LocalEdits}
        viewer={{ left: 0, top: 0, right: 400, bottom: 300 }}
        adjusting={false}
      />
    )
    return { ...shown, local }
  }
  const hint = () => screen.queryByTestId('tool-hint')?.textContent ?? null

  it('is said until it has been done once', () => {
    const { unmount } = show([createMaskPart('linear')])
    expect(hint()).toBe('Drag the points to place the gradient.')
    unmount()
    show([{ ...createMaskPart('linear'), from: [0.1, 0.1] } as MaskPart])
    expect(hint()).toBeNull()
  })

  it('is said in the words of a template, until the layer applies somewhere', () => {
    const { unmount } = show([createMaskPart('brush')], {}, true, 'skin')
    expect(hint()).toBe('Paint over the skin, and leave out eyes and lips.')
    unmount()
    const tool = { type: 'object', op: 'add', background: true, first: true }
    show([createMaskPart('brush')], { tool, part: undefined }, true, 'background')
    expect(hint()).toBe('Tap the object that keeps its colors.')
  })

  it('says what a tap does, but not while something is worked on', () => {
    const background = { type: 'object', op: null, background: true }
    const { unmount } = show([], { tool: background })
    expect(hint()).toBe('Tap the object. Everything around it gets edited.')
    unmount()
    const place = { point: [0.5, 0.5] }
    show([], { tool: background, works: [{ id: 1, title: 'Finding…', place, since: null }] })
    expect(hint()).toBeNull()
  })
  it('says that the layer is hidden, and shows it', () => {
    const { local } = show([createMaskPart('brush')], {}, false)
    expect(hint()).toMatch(/^This layer is hidden\./)
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
    const [, change] = local.changeLayer.mock.calls[0]
    expect(change({ enabled: false })).toEqual({ enabled: true })
  })

  it('says why the brush cannot paint, and does not', () => {
    const { local } = show([createMaskPart('brush')], { limit: 'No room.' })
    expect(hint()).toBe('No room.')
    const area = screen.getByTestId('brush-area')
    fireEvent.pointerDown(area, { button: 0, pointerId: 1, isPrimary: true })
    fireEvent.pointerUp(area, { pointerId: 1 })
    expect(local.paint).not.toHaveBeenCalled()
  })

  it('can be done with the keyboard: a cross that the arrow keys move, and Enter', () => {
    const { local } = show([], { tool: { type: 'object', op: null } })
    const area = screen.getByRole('button', { name: 'Choose the object at a place' })
    fireEvent.keyDown(area, { key: 'ArrowRight', shiftKey: true })
    fireEvent.keyDown(area, { key: 'ArrowUp' })
    fireEvent.keyDown(area, { key: 'Enter' })
    const [[x, y]] = local.pickObject.mock.calls[0]
    expect(x).toBeCloseTo(0.55)
    expect(y).toBeCloseTo(0.49)
  })

  it('marks truly what an object adds and what it leaves out', () => {
    const image: MaskPart = { type: 'image', image: 'a', quarters: 0, feather: 0 }
    const points = [{ x: 0.5, y: 0.5, keep: true }]
    const { unmount } = show([image], { points })
    expect(screen.getByText('+')).toBeInTheDocument()
    unmount()
    show([{ ...image, op: 'subtract' }], { points })
    expect(screen.getByText('−')).toBeInTheDocument()
  })
  it('shows the brush while its size or soft edge changes, as a finger has no cursor', () => {
    const mask = [createMaskPart('brush')]
    const layer = { id: 'l', name: 'l', enabled: true, opacity: 1, look: createLayerLook(), mask }
    const at = (size: number, softness = 0.5) => (
      <PhotoToolOverlay
        map={map}
        state={{ ...createDefaultQuickFixState(), layers: [layer] }}
        width={400}
        height={300}
        adjustments={null}
        source={{ url: '/photo', assetId: 'a' }}
        local={
          {
            ...{ tool: { type: 'mask', part: 0 }, layer, part: mask[0], limit: null, works: [] },
            brush: { size, softness, opacity: 1 },
          } as unknown as LocalEdits
        }
        viewer={{ left: 0, top: 0, right: 400, bottom: 300 }}
        adjusting={false}
      />
    )
    vi.useFakeTimers()
    const { rerender } = render(at(0.5))
    expect(screen.queryByTestId('brush-preview')).toBeNull()
    rerender(at(0.6))
    expect(screen.getByTestId('brush-preview')).toHaveStyle({ left: '200px', top: '150px' })
    act(() => void vi.runAllTimers())
    expect(screen.queryByTestId('brush-preview')).toBeNull()
    rerender(at(0.6, 0.7))
    expect(screen.getByTestId('brush-preview')).toBeInTheDocument()
    act(() => void vi.runAllTimers())
    vi.useRealTimers()
  })
})

describe('the first thing on the photo', () => {
  const open = (tool: unknown, mask: MaskPart[]) => {
    const layer = { id: 'l', name: 'Sky', enabled: true, opacity: 1, look: createLayerLook(), mask }
    const local = {
      ...{ tool, layer, works: [], failure: null, outcome: null, erase: false, showMask: false },
      brush: { size: 0.5, softness: 0.5, opacity: 0.4 },
      placePart: vi.fn(),
      part: (tool as { part?: number }).part === undefined ? undefined : mask[0],
      limit: null,
      paint: vi.fn(),
      cancel: vi.fn(),
    }
    render(
      <PhotoToolOverlay
        {...{ map, state: { ...createDefaultQuickFixState(), layers: [layer] } }}
        width={400}
        height={400}
        adjustments={null}
        source={{ url: '/photo', assetId: 'a' }}
        local={local as unknown as LocalEdits}
        viewer={{ left: 0, top: 0, right: 400, bottom: 400 }}
        adjusting={false}
      />
    )
    return local
  }
  const at = (clientX: number, clientY: number, more = {}) => ({
    ...{ clientX, clientY, pointerId: 1, button: 0, pointerType: 'mouse', isPrimary: true },
    ...more,
  })

  it('draws a gradient with one movement, also with the keyboard', () => {
    const local = open({ type: 'place', shape: 'linear' }, [createMaskPart('brush')])
    expect(screen.getByTestId('tool-hint')).toHaveTextContent('strongest where you begin')
    const area = screen.getByRole('button', { name: 'Put the gradient on the photo' })
    fireEvent.pointerDown(area, at(200, 40))
    fireEvent.pointerMove(area, at(200, 100))
    expect(local.placePart).toHaveBeenLastCalledWith(
      { type: 'linear', from: [0.5, 0.1], to: [0.5, 0.25] },
      false
    )
    fireEvent.pointerUp(area, at(200, 200))
    const done = { type: 'linear', from: [0.5, 0.1], to: [0.5, 0.5] }
    expect(local.placePart).toHaveBeenLastCalledWith(done, true)
    fireEvent.keyDown(area, { key: 'Enter' })
    expect(local.placePart).toHaveBeenLastCalledWith(createMaskPart('linear'), true)
  })

  it('takes a tap for a circle of the usual size, and leaves two fingers to the zoom', () => {
    const local = open({ type: 'place', shape: 'radial' }, [createMaskPart('brush')])
    const area = screen.getByTestId('place-area')
    fireEvent.pointerDown(area, at(100, 100))
    fireEvent.pointerDown(area, at(300, 300, { pointerId: 2 }))
    expect(local.cancel).toHaveBeenCalled()
    fireEvent.pointerUp(area, at(100, 100))
    expect(local.placePart).not.toHaveBeenCalled()
    fireEvent.pointerDown(area, at(100, 200))
    fireEvent.pointerUp(area, at(100, 200))
    expect(local.placePart).toHaveBeenCalledWith(
      { ...createMaskPart('radial'), center: [0.25, 0.5] },
      true
    )
  })

  it('paints as strong as a pen was pressed at most', () => {
    const local = open({ type: 'mask', part: 0 }, [createMaskPart('brush')])
    const area = screen.getByTestId('brush-area')
    area.setPointerCapture = vi.fn()
    const pen = (x: number, pressure: number) => at(x, 200, { pointerType: 'pen', pressure })
    fireEvent.pointerDown(area, pen(40, 0.1))
    const opacity = () => local.paint.mock.lastCall![0].opacity
    expect(opacity()).toBeCloseTo(0.08)
    fireEvent.pointerMove(area, pen(120, 0.25))
    expect(opacity()).toBeCloseTo(0.2)
    fireEvent.pointerMove(area, pen(200, 0.1))
    expect(opacity()).toBeCloseTo(0.2)
  })
})
