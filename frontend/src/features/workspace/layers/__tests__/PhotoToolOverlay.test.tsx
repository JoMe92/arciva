import { fireEvent, render, screen } from '@testing-library/react'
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

describe('marks of dust', () => {
  const open = () => {
    const local = {
      tool: { type: 'dust' },
      brush: { size: 0.5, softness: 0.5, opacity: 1 },
      step: null,
      layer: null,
      works: [],
      failure: null,
      outcome: null,
      selectStep: vi.fn(),
      addRepair: vi.fn(),
    }
    const touched = vi.fn()
    const state = { ...createDefaultQuickFixState(), retouch: [dust(0.2, 0.01), dust(0.6, 0.1)] }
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

  it('are not larger than what is seen, so that dust beside them can be painted over', () => {
    open()
    expect(screen.getByRole('button', { name: 'Dust 1' })).toHaveStyle({ width: '18px' })
    expect(screen.getByRole('button', { name: 'Dust 2' })).toHaveStyle({ width: '86px' })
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
    expect(screen.getByTestId('work-place')).toHaveClass('work-place')
    expect(screen.getByTestId('work-place').querySelectorAll('path')).toHaveLength(2)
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

  it('says what did not work, and offers it again', () => {
    const again = vi.fn()
    show({ failure: { message: 'Removing did not work.', place: { stroke }, again } })
    expect(screen.getByRole('alert')).toHaveTextContent('Removing did not work.')
    expect(screen.getByTestId('work-place')).not.toHaveClass('work-place')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(again).toHaveBeenCalledOnce()
  })

  it('announces the end', () => {
    show({ outcome: 'cancelled' })
    expect(screen.getByRole('status')).toHaveTextContent('Cancelled. The photo is as it was.')
  })
})

describe('what to do on the photo', () => {
  const show = (mask: MaskPart[], values: object = {}) => {
    const layer = { id: 'l', name: 'l', enabled: true, opacity: 1, look: createLayerLook(), mask }
    const local = {
      tool: { type: 'mask', part: 0 },
      brush: { size: 0.5, softness: 0.5, opacity: 1 },
      ...{ layer, points: [], works: [], step: null, failure: null, outcome: null },
      ...values,
    }
    return render(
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
  }
  const hint = () => screen.queryByTestId('tool-hint')?.textContent ?? null

  it('is said until it has been done once', () => {
    const { unmount } = show([createMaskPart('linear')])
    expect(hint()).toBe('Drag the points to place the gradient.')
    unmount()
    show([{ ...createMaskPart('linear'), from: [0.1, 0.1] } as MaskPart])
    expect(hint()).toBeNull()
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
})

describe('the first thing on the photo', () => {
  const open = (tool: unknown, mask: MaskPart[]) => {
    const layer = { id: 'l', name: 'Sky', enabled: true, opacity: 1, look: createLayerLook(), mask }
    const local = {
      ...{ tool, layer, works: [], failure: null, outcome: null, erase: false, showMask: false },
      brush: { size: 0.5, softness: 0.5, opacity: 0.4 },
      placePart: vi.fn(),
      changePart: vi.fn(),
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
    const opacity = () => local.changePart.mock.lastCall![1].strokes[0].opacity
    expect(opacity()).toBeCloseTo(0.08)
    fireEvent.pointerMove(area, pen(120, 0.25))
    expect(opacity()).toBeCloseTo(0.2)
    fireEvent.pointerMove(area, pen(200, 0.1))
    expect(opacity()).toBeCloseTo(0.2)
  })
})
