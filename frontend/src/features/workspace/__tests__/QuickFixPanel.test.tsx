import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { createDefaultQuickFixState } from '../quickFixState'

function renderPanel(compact: boolean, onAuto?: (action: string) => void) {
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
        />
      </MemoryRouter>
    </QueryClientProvider>
  )
}

describe('QuickFixPanel', () => {
  it('shows one tool at a time on phones and marks the changed ones', () => {
    renderPanel(true)
    expect(screen.getByRole('region', { name: 'Exposure' })).toBeInTheDocument()
    expect(screen.queryByText('Crop photo')).not.toBeInTheDocument()
    expect(screen.getAllByRole('img', { name: 'changed' })).toHaveLength(1)
    // A message above the sliders would move them during a drag.
    expect(screen.queryByText(/Updating live preview/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Crop' }))
    expect(screen.getByText('Crop photo')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Exposure' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  })

  it('opens every tool of the bar', () => {
    renderPanel(true)
    for (const button of screen.getByRole('group', { name: 'Tools' }).querySelectorAll('button')) {
      fireEvent.click(button)
      expect(screen.getAllByRole('region')).toHaveLength(1)
    }
  })

  it.each([true, false])('sets a tool to what suits the photo (compact: %s)', (compact) => {
    const onAuto = vi.fn()
    renderPanel(compact, onAuto)
    const open = (name: string) => {
      if (compact) fireEvent.click(screen.getByRole('button', { name }))
    }
    open('Exposure')
    fireEvent.click(screen.getByRole('button', { name: 'Auto exposure' }))
    open('Color')
    fireEvent.click(screen.getByRole('button', { name: 'Auto color' }))
    open('Crop')
    fireEvent.click(screen.getByRole('button', { name: 'Straighten' }))
    expect(onAuto.mock.calls).toEqual([['auto_exposure'], ['auto_white_balance'], ['auto_crop']])
  })

  it('starts with what most photos need and remembers what was opened', () => {
    window.localStorage.clear()
    const { unmount } = renderPanel(false)
    const titles = screen.getAllByRole('button', { expanded: true }).map((b) => b.textContent)
    expect(titles[0]).toBe('Exposure')
    const vignette = () => screen.getByRole('button', { name: /^Vignette/ })
    expect(vignette()).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(vignette())
    unmount()
    renderPanel(false)
    expect(vignette()).toHaveAttribute('aria-expanded', 'true')
  })

  it('shows all groups on larger screens', () => {
    renderPanel(false)
    expect(screen.queryByRole('group', { name: 'Tools' })).not.toBeInTheDocument()
    expect(screen.getByText('Crop photo')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vignette changed' })).toBeInTheDocument()
  })
})
