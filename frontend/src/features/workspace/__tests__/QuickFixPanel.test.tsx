import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { createDefaultQuickFixState } from '../quickFixState'

/** Enough of the layers for a panel in which none is chosen. */
const LOCAL = {
  layer: null,
  tool: null,
  step: null,
  display: { view: 'always', color: 'red' },
} as unknown as React.ComponentProps<typeof QuickFixPanel>['local']

function renderPanel(
  compact: boolean,
  onAuto?: (action: string) => void,
  props: Partial<React.ComponentProps<typeof QuickFixPanel>> = {}
) {
  const state = createDefaultQuickFixState()
  state.vignette.amount = -0.4
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <QuickFixPanel
          compact={compact}
          hasSelection
          selectionCount={1}
          onStartCrop={vi.fn()}
          cropping={false}
          onAuto={onAuto}
          quickFixState={state}
          onQuickFixChange={vi.fn()}
          onQuickFixGroupReset={vi.fn()}
          onQuickFixGlobalReset={vi.fn()}
          previewBusy
          onUndo={vi.fn()}
          onRedo={vi.fn()}
          {...props}
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('QuickFixPanel', () => {
  beforeEach(() => window.localStorage.clear())
  const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))

  it.each([true, false])('has six parts at most, in the same order (compact: %s)', (compact) => {
    renderPanel(compact, undefined, { onApplyLook: vi.fn(), local: LOCAL })
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent?.trim())).toEqual([
      'Light',
      'Color',
      'Crop',
      'Detail',
      'Looks',
      compact ? 'Local' : 'Retouch',
    ])
    expect(screen.getByRole('tab', { name: 'Detail changed' })).toBeInTheDocument()
  })

  it('has the tool for film first, but does not begin with it on phones', () => {
    renderPanel(true, undefined, { film: true })
    const tools = screen.getByRole('group', { name: 'Tools' }).querySelectorAll('button')
    expect([...tools].map((tool) => tool.textContent?.trim())).toEqual([
      'Film',
      'Exposure',
      'Levels',
      'Curves',
    ])
    expect(tools[1]).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows one tool at a time on phones and marks the changed ones', () => {
    renderPanel(true)
    expect(screen.getByRole('region', { name: 'Exposure' })).toBeInTheDocument()
    expect(screen.queryByText('Crop photo')).not.toBeInTheDocument()

    openTab('Detail changed')
    fireEvent.click(screen.getByRole('button', { name: 'Vignette changed' }))
    expect(screen.getByRole('region', { name: 'Vignette' })).toBeInTheDocument()
    openTab('Crop')
    expect(screen.getByText('Crop photo')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Exposure' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    // Each part remembers its tool.
    openTab('Detail changed')
    expect(screen.getByRole('region', { name: 'Vignette' })).toBeInTheDocument()
  })

  it('opens every tool of the bar', () => {
    renderPanel(true)
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab)
      const tools = screen.queryByRole('group', { name: 'Tools' })?.querySelectorAll('button') ?? []
      for (const button of tools) {
        fireEvent.click(button)
        expect(screen.getAllByRole('region')).toHaveLength(1)
      }
    }
  })

  it.each([true, false])('sets a tool to what suits the photo (compact: %s)', (compact) => {
    const onAuto = vi.fn()
    renderPanel(compact, onAuto)
    // The bar of a phone still has the tool that was used last.
    if (compact) fireEvent.click(screen.getByRole('button', { name: 'Exposure' }))
    fireEvent.click(screen.getByRole('button', { name: 'Auto exposure' }))
    openTab('Color')
    if (compact) fireEvent.click(screen.getByRole('button', { name: 'Color' }))
    fireEvent.click(screen.getByRole('button', { name: 'Auto color' }))
    openTab('Crop')
    if (compact) fireEvent.click(screen.getByRole('button', { name: 'Crop' }))
    fireEvent.click(screen.getByRole('button', { name: 'Straighten' }))
    expect(onAuto.mock.calls).toEqual([['auto_exposure'], ['auto_white_balance'], ['auto_crop']])
  })

  it('opens the first tool of a part, and remembers the part and what was opened', () => {
    const { unmount } = renderPanel(false)
    const open = () => screen.getAllByRole('button', { expanded: true }).map((b) => b.textContent)
    expect(open()).toEqual(['Exposure'])
    openTab('Detail changed')
    expect(open()).toEqual(['Detail & Denoise'])
    const vignette = () => screen.getByRole('button', { name: 'Vignette changed' })
    fireEvent.click(vignette())
    unmount()
    renderPanel(false)
    expect(vignette()).toHaveAttribute('aria-expanded', 'true')
  })

  it('resets a tool in its head, and shows the photo without it while the eye is held', () => {
    const onQuickFixGroupReset = vi.fn()
    const onLiveStateChange = vi.fn()
    renderPanel(false, undefined, { onQuickFixGroupReset, onLiveStateChange })
    // Without changes, there is nothing to take back.
    expect(screen.getByRole('button', { name: 'Reset exposure' })).toBeDisabled()
    openTab('Detail changed')
    const eye = screen.getByRole('button', { name: 'Hold to show the photo without vignette' })
    fireEvent.keyDown(eye, { key: ' ' })
    expect(onLiveStateChange.mock.lastCall![0].vignette.amount).toBe(0)
    fireEvent.keyUp(eye, { key: ' ' })
    expect(onLiveStateChange).toHaveBeenLastCalledWith(null)
    fireEvent.click(screen.getByRole('button', { name: 'Reset vignette' }))
    expect(onQuickFixGroupReset).toHaveBeenCalledWith('vignette')
  })

  it('makes one step of a drag, also with a rest on the way', () => {
    vi.useFakeTimers()
    try {
      const onQuickFixChange = vi.fn()
      renderPanel(true, undefined, { onQuickFixChange })
      openTab('Light')
      const slider = screen.getByTestId('quickfix-exposure-slider')
      fireEvent.pointerDown(slider, { pointerId: 1 })
      fireEvent.change(slider, { target: { value: '25' } })
      act(() => void vi.advanceTimersByTime(1000))
      expect(onQuickFixChange).not.toHaveBeenCalled()
      fireEvent.change(slider, { target: { value: '50' } })
      fireEvent.pointerUp(slider, { pointerId: 1 })
      expect(onQuickFixChange).toHaveBeenCalledTimes(1)
      const change = onQuickFixChange.mock.calls[0][0]
      expect(change(createDefaultQuickFixState()).exposure.exposure).toBe(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it('makes one step of a drag with each slider, which then loses the focus', () => {
    const onQuickFixChange = vi.fn()
    const { container } = renderPanel(false, undefined, { onQuickFixChange })
    const moved = new Set<string>()
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab)
      for (const closed of screen.queryAllByRole('button', { expanded: false }))
        if (closed.getAttribute('aria-haspopup') === null) fireEvent.click(closed)
      for (const slider of container.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
        if (slider.disabled) continue
        onQuickFixChange.mockClear()
        act(() => slider.focus())
        fireEvent.pointerDown(slider, { pointerId: 1 })
        fireEvent.change(slider, { target: { value: slider.value === '50' ? '20' : '50' } })
        fireEvent.pointerUp(slider, { pointerId: 1 })
        expect(slider).not.toHaveFocus()
        const name = slider.getAttribute('aria-label')!
        expect(onQuickFixChange, name).toHaveBeenCalledTimes(1)
        moved.add(name)
      }
    }
    expect(moved.size).toBeGreaterThan(20)
  })

  it('offers split toning only for photos that have it', () => {
    const { unmount } = renderPanel(false)
    openTab('Color')
    expect(screen.queryByRole('button', { name: /^Split Toning/ })).toBeNull()
    unmount()
    const toned = createDefaultQuickFixState()
    toned.splitToning.shadowSat = 0.4
    renderPanel(false, undefined, { quickFixState: toned })
    expect(screen.getByRole('button', { name: 'Split Toning changed' })).toBeInTheDocument()
  })

  it('keeps what concerns all edits above the tools', () => {
    const onCopyEdits = vi.fn()
    renderPanel(false, undefined, { onCopyEdits })
    const all = within(screen.getByRole('group', { name: 'All edits' }))
    fireEvent.click(all.getByRole('button', { name: 'Copy edits' }))
    expect(onCopyEdits).toHaveBeenCalledOnce()
    // Nothing was copied before, and the tooltip says so.
    expect(all.getByRole('button', { name: 'Paste edits' })).toBeDisabled()
    expect(all.getByRole('button', { name: 'Paste edits' })).toHaveAttribute(
      'title',
      'Copy the edits of a photo first.'
    )
    expect(all.getByRole('button', { name: 'Reset all' })).toBeEnabled()
  })

  it.each([true, false])('says how many photos a change applies to (compact: %s)', (compact) => {
    const several = { selectionCount: 3, onApplyToSelectionChange: vi.fn() }
    const { unmount } = renderPanel(compact, undefined, several)
    expect(screen.getByRole('switch', { name: 'Edit all 3 selected photos' })).not.toBeChecked()
    expect(screen.getByText('Changes apply only to the open photo.')).toBeInTheDocument()
    if (!compact) expect(screen.getByRole('button', { name: 'Reset all' })).toBeEnabled()
    unmount()

    renderPanel(compact, undefined, { ...several, applyToSelection: true, editedCount: 3 })
    expect(screen.getByText('Changes apply to 3 photos.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Reset all' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset 3 photos' })).toBeInTheDocument()
  })
})
