import React from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { createDefaultQuickFixState, createLayerLook, type QuickFixState } from '../quickFixState'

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

  describe('color or black and white', () => {
    /** A panel that keeps what is changed. */
    function openColor(
      compact: boolean,
      edit: (state: QuickFixState) => void = () => {},
      props: Partial<React.ComponentProps<typeof QuickFixPanel>> = {}
    ) {
      const initial = createDefaultQuickFixState()
      edit(initial)
      const latest = { current: initial }
      function Host() {
        const [state, setState] = React.useState(initial)
        React.useEffect(() => {
          latest.current = state
        }, [state])
        return (
          <QuickFixPanel
            compact={compact}
            hasSelection
            selectionCount={1}
            onStartCrop={vi.fn()}
            cropping={false}
            quickFixState={state}
            onQuickFixChange={setState}
            onQuickFixGroupReset={vi.fn()}
            onQuickFixGlobalReset={vi.fn()}
            previewBusy={false}
            {...props}
          />
        )
      }
      render(
        <QueryClientProvider client={new QueryClient()}>
          <MemoryRouter>
            <Host />
          </MemoryRouter>
        </QueryClientProvider>
      )
      fireEvent.click(screen.getByRole('tab', { name: /^Color/ }))
      // A phone still has the tool of the last test. The choice stands in the first one.
      const bar = compact ? screen.queryByRole('group', { name: 'Tools' }) : null
      if (bar) fireEvent.click(within(bar).getAllByRole('button')[0])
      return latest
    }
    const choose = (name: string) => fireEvent.click(screen.getByRole('radio', { name }))
    const tools = () =>
      [...screen.getByRole('group', { name: 'Tools' }).querySelectorAll('button')].map((tool) =>
        tool.textContent?.replace('changed', '').trim()
      )

    it('shows only the tools that suit it, and keeps the values', () => {
      const state = openColor(true, (edits) => {
        edits.color.vibrance = 0.4
      })
      expect(tools()).toEqual(['Color', 'HSL', 'Point color', 'Grading'])
      choose('Black & White')
      expect(tools()).toEqual(['Mix', 'Toning'])
      expect(state.current.blackWhite.enabled).toBe(true)
      expect(state.current.color.vibrance).toBe(0)
      choose('Color')
      expect(state.current.color.vibrance).toBe(0.4)
    })

    it('has the temperature under "More", and calls the wheels toning', () => {
      openColor(false, (edits) => {
        edits.blackWhite.enabled = true
      })
      expect(screen.getByRole('button', { name: /^Toning/ })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'HSL' })).not.toBeInTheDocument()
      const more = screen.getByText('More').closest('details')!
      expect(within(more).getByRole('slider', { name: 'Temperature' })).toBeInTheDocument()
    })

    it('stands in the first tool of a phone, and leaves the wheels their room', () => {
      openColor(true)
      fireEvent.click(screen.getByRole('button', { name: 'Grading' }))
      expect(screen.queryByRole('radio', { name: 'Black & White' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Color' }))
      expect(screen.getByRole('radio', { name: 'Black & White' })).toBeInTheDocument()
    })

    it('says in every other tool of a phone why there are no colors', () => {
      openColor(
        true,
        (edits) => {
          edits.profile = { id: 'fujifilm-acros' }
        },
        { photo: { id: 'p', type: 'RAW' } }
      )
      fireEvent.click(screen.getByRole('button', { name: 'HSL' }))
      expect(screen.getByText(/The profile “ACROS” has already/)).toBeInTheDocument()
      expect(screen.queryByRole('radio', { name: 'Black & White' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Grading' }))
      expect(screen.queryByText(/The profile “ACROS” has already/)).not.toBeInTheDocument()
    })

    it('says when hidden colors still change the grays, and sets them aside', () => {
      const state = openColor(false, (edits) => {
        edits.blackWhite.enabled = true
        edits.color.saturation = -1
      })
      fireEvent.click(screen.getByRole('button', { name: 'Set colors aside' }))
      expect(state.current.color.saturation).toBe(0)
      expect(state.current.blackWhite.aside?.saturation).toBe(-1)
      expect(screen.queryByRole('button', { name: 'Set colors aside' })).not.toBeInTheDocument()
    })

    it('offers a color profile when that of the camera is gray', () => {
      const state = openColor(
        false,
        (edits) => {
          edits.profile = { id: 'fujifilm-acros' }
          edits.blackWhite.enabled = true
        },
        { photo: { id: 'p', type: 'RAW' } }
      )
      expect(screen.getByText(/The profile “ACROS” has already/)).toBeInTheDocument()
      expect(screen.getByRole('slider', { name: 'Blues' })).toBeDisabled()
      fireEvent.click(screen.getByRole('button', { name: 'Use a color profile' }))
      expect(state.current.profile).toEqual({ id: null })
      expect(screen.getByRole('slider', { name: 'Blues' })).toBeEnabled()
    })

    it('has nothing to move without colors but temperature and tint, and says so', () => {
      openColor(
        true,
        (edits) => {
          edits.profile = { id: 'fujifilm-acros' }
          edits.color.saturation = 0.5
        },
        { photo: { id: 'p', type: 'RAW' } }
      )
      expect(screen.getByRole('slider', { name: 'Saturation' })).toBeDisabled()
      expect(screen.getByRole('slider', { name: 'Vibrance' })).toBeDisabled()
      expect(screen.getByRole('slider', { name: 'Temperature' })).toBeEnabled()
      expect(screen.getByText(/Temperature and tint can still color/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'HSL' }))
      expect(screen.getByRole('slider', { name: 'Hue' })).toBeDisabled()
    })

    it('names the steps to undo', () => {
      const names: (string | undefined)[] = []
      const state = createDefaultQuickFixState()
      state.blackWhite.enabled = true
      renderPanel(false, undefined, {
        quickFixState: state,
        onQuickFixChange: (_, description) => names.push(description),
      })
      fireEvent.click(screen.getByRole('tab', { name: /^Color/ }))
      fireEvent.click(screen.getByRole('radio', { name: 'Red' }))
      fireEvent.click(screen.getByRole('radio', { name: 'Color' }))
      expect(names).toEqual(['Color filter', 'Black & White'])
    })

    it('switches a layer alone, and says when the photo has no colors for it', () => {
      const layer = { id: 'a', name: 'Sky', enabled: true, opacity: 1, mask: [] }
      const local = { ...LOCAL, layer: { ...layer, look: createLayerLook() } } as typeof LOCAL
      const state = openColor(
        true,
        (edits) => {
          edits.layers = [{ ...layer, look: createLayerLook() }]
        },
        { local }
      )
      choose('Black & White')
      expect(state.current.blackWhite.enabled).toBe(false)
      expect(state.current.layers[0].look.blackWhite.enabled).toBe(true)
      expect(tools()).toEqual(['Mix', 'Toning'])
    })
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
