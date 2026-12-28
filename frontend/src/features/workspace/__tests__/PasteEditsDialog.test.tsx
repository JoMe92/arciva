import { fireEvent, render, renderHook, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useEditShortcuts } from '../components/CompareButton'
import { PasteEditsDialog } from '../components/PasteEditsDialog'
import { copyGroups, createDefaultQuickFixState, groupsToCopy } from '../quickFixState'

const source = () => {
  const state = createDefaultQuickFixState()
  state.exposure.exposure = 0.5
  state.color.temperature = 0.4
  state.crop.rotation = 5
  state.retouch = [{ type: 'heal', strokes: [], offset: [0.1, 0.1], opacity: 1 }]
  return state
}

describe('paste some edits', () => {
  it('offers what was changed, without repairs', () => {
    expect(groupsToCopy(source()).map(({ group }) => group)).toEqual(['exposure', 'color', 'crop'])
    expect(groupsToCopy(createDefaultQuickFixState())).toEqual([])
    expect(groupsToCopy(null)).toEqual([])
  })

  it('replaces only the chosen groups', () => {
    const target = createDefaultQuickFixState()
    target.exposure.exposure = -0.2
    target.color.temperature = -0.3
    target.vignette.amount = 0.6
    const next = copyGroups(source(), target, new Set(['color']))
    expect(next).toEqual({ ...target, color: source().color })
  })

  it('leaves out the crop until it is chosen', () => {
    const onPaste = vi.fn()
    const onClose = vi.fn()
    render(
      <PasteEditsDialog
        count={3}
        groups={groupsToCopy(source())}
        onPaste={onPaste}
        onClose={onClose}
      />
    )
    expect(screen.getByLabelText('Crop & Align')).not.toBeChecked()
    fireEvent.click(screen.getByLabelText('Exposure'))
    fireEvent.click(screen.getByLabelText('Crop & Align'))
    fireEvent.click(screen.getByRole('button', { name: 'Paste' }))
    expect(onPaste).toHaveBeenCalledWith(new Set(['color', 'crop']))
    expect(onClose).toHaveBeenCalled()
  })

  it('has the crop chosen if nothing else was copied', () => {
    const state = createDefaultQuickFixState()
    state.crop.rotation = 5
    render(
      <PasteEditsDialog
        count={1}
        groups={groupsToCopy(state)}
        onPaste={vi.fn()}
        onClose={vi.fn()}
      />
    )
    expect(screen.getByLabelText('Crop & Align')).toBeChecked()
  })

  it('has its own shortcut', () => {
    const onPaste = vi.fn()
    const onPasteChosen = vi.fn()
    renderHook(() => useEditShortcuts({ onPaste, onPasteChosen }))
    fireEvent.keyDown(window, { key: 'V', shiftKey: true })
    expect([onPaste.mock.calls.length, onPasteChosen.mock.calls.length]).toEqual([0, 1])
    fireEvent.keyDown(window, { key: 'v' })
    expect(onPaste).toHaveBeenCalledTimes(1)
  })
})
