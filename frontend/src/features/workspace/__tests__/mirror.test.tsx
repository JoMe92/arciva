import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { CropControls } from '../components/CropControls'
import { chooseRatio, createCropDraft, type CropDraft } from '../cropUtils'
import { createPhotoMap } from '../layers/photoMap'
import { createDefaultQuickFixState, mirrorEdits } from '../quickFixState'

const edited = () => {
  const state = createDefaultQuickFixState()
  state.crop = {
    rotation: 7,
    aspectRatio: null,
    rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.6 },
  }
  Object.assign(state.geometry, { vertical: 0.4, horizontal: -0.3, distortionK1: 0.1 })
  return state
}

describe('mirrorEdits', () => {
  // The map follows the same steps as the renderer.
  it.each(['horizontal', 'vertical'] as const)('shows the same part mirrored (%s)', (axis) => {
    const before = edited()
    const after = mirrorEdits(before, axis)
    const [from, to] = [before, after].map((s) => createPhotoMap(s.crop, s.geometry, 1.5))
    for (const [x, y] of [
      [0, 0],
      [0.2, 0.7],
      [0.9, 0.4],
      [1, 1],
    ]) {
      const expected = from.toPhoto(x, y)
      const point = axis === 'horizontal' ? to.toPhoto(1 - x, y) : to.toPhoto(x, 1 - y)
      expect(point[0]).toBeCloseTo(expected[0], 6)
      expect(point[1]).toBeCloseTo(expected[1], 6)
    }
  })

  it('brings the photo back the second time and does not change the first state', () => {
    const before = edited()
    const twice = mirrorEdits(mirrorEdits(before, 'horizontal'), 'horizontal')
    expect(before).toEqual(edited())
    expect(twice.geometry).toEqual(before.geometry)
    expect(twice.crop.rotation).toBe(7)
    expect(twice.crop.rect!.x).toBeCloseTo(0.1)
  })
})

describe('own ratio in the crop', () => {
  function Crop({ onDraft }: { onDraft: (draft: CropDraft) => void }) {
    const [draft, setDraft] = useState(() =>
      createCropDraft('a', { rotation: 0, aspectRatio: null, rect: null }, 1.5)
    )
    onDraft(draft)
    return <CropControls draft={draft} onChange={setDraft} onCancel={vi.fn()} onDone={vi.fn()} />
  }

  it('takes typed numbers, marks unusable ones, and turns them with the frame', () => {
    let draft!: CropDraft
    render(<Crop onDraft={(next) => (draft = next)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Own' }))
    expect(screen.getByLabelText('Width of the ratio')).toHaveValue('3')
    fireEvent.change(screen.getByLabelText('Width of the ratio'), { target: { value: '2,39' } })
    fireEvent.change(screen.getByLabelText('Height of the ratio'), { target: { value: '1' } })
    expect(draft.ratio).toBeCloseTo(2.39)

    fireEvent.change(screen.getByLabelText('Height of the ratio'), { target: { value: '' } })
    expect(screen.getByLabelText('Height of the ratio')).toHaveAttribute('aria-invalid', 'true')
    expect(draft.ratio).toBeCloseTo(2.39)

    fireEvent.click(screen.getByRole('button', { name: 'Turn frame' }))
    expect(screen.getByLabelText('Width of the ratio')).toHaveValue('1')
    expect(screen.getByLabelText('Height of the ratio')).toHaveValue('2.39')
    fireEvent.click(screen.getByRole('button', { name: '1:1' }))
    expect(screen.queryByLabelText('Width of the ratio')).toBeNull()
    expect(draft).toEqual(chooseRatio(draft, '1:1'))
  })
})
