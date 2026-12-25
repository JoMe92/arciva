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
