import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { createDefaultQuickFixState } from '../../quickFixState'
import type { PhotoMap } from '../photoMap'
import { PhotoToolOverlay } from '../PhotoToolOverlay'
import type { Repair } from '../types'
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
