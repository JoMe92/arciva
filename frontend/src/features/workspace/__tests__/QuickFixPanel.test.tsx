import React from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CropBar } from '../components/CropControls'
import { CropFrame } from '../components/CropFrame'
import { TAB_KEY } from '../components/editTools'
import { rememberGroup } from '../components/openGroups'
import { QuickFixPanel } from '../components/QuickFixPanel'
import { createCropDraft } from '../cropUtils'
import { createMaskPart } from '../layers/layerState'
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
          cropping={false}
          crop={{
            draft: createCropDraft('a', state.crop, 1.5),
            onChange: vi.fn(),
            onCancel: vi.fn(),
            onDone: vi.fn(),
          }}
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

  it.each([true, false])('has the parts in the order of the work (compact: %s)', (compact) => {
    renderPanel(compact, undefined, { onApplyLook: vi.fn(), local: LOCAL })
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent?.trim())).toEqual([
      'Develop',
      'Light',
      'Color',
      'Crop',
      'Detail',
      'Looks',
      compact ? 'Layers' : 'Retouch',
    ])
    expect(screen.getByRole('tab', { name: 'Detail changed' })).toBeInTheDocument()
  })

  const photo = (type: 'RAW' | 'JPEG', onPhone = false) => ({ id: 'a', type, onPhone })

  it.each([true, false])('keeps the parts for every kind of photo (compact: %s)', (compact) => {
    const names = () => screen.getAllByRole('tab').map((tab) => tab.textContent?.trim())
    const { unmount } = renderPanel(compact, undefined, { photo: photo('RAW') })
    const parts = names()
    openTab('Develop')
    // All of it is there at once, also on a phone, and the rare tool is closed.
    expect(screen.getByRole('button', { name: /^Camera profile/ })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
    expect(screen.getByRole('button', { name: /^Calibration/ })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
    unmount()

    const { unmount: close } = renderPanel(compact, undefined, { photo: photo('JPEG') })
    expect(names()).toEqual(parts)
    expect(screen.getByRole('tab', { name: 'Develop' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/Is this a scan of film/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Camera profile/ })).toBeNull()
    openTab('Light')
    expect(screen.queryByText(/Is this a scan of film/)).toBeNull()
    close()

    renderPanel(compact, undefined, { photo: photo('RAW', true) })
    openTab('Develop')
    expect(screen.getByText(/as soon as it has it/)).toBeInTheDocument()
  })

  it.each([
    ['RAW', false, 'Develop'],
    ['JPEG', true, 'Develop'],
    ['JPEG', false, 'Light'],
  ] as const)(
    'begins with the part that suits the first photo: %s, scan %s',
    (type, scan, part) => {
      const { unmount } = renderPanel(false, undefined, { photo: photo(type), film: true, scan })
      const selected = () => screen.getByRole('tab', { selected: true }).textContent?.trim()
      expect(selected()).toBe(part)
      openTab('Color')
      unmount()
      renderPanel(false, undefined, { photo: photo(type), film: true, scan })
      expect(selected()).toBe('Color')
    }
  )

  it('ends drawing lines when Geometry closes', () => {
    window.localStorage.setItem(TAB_KEY, 'crop')
    rememberGroup('Geometry', true)
    const close = vi.fn()
    const lines = { active: true, lines: [], close } as unknown as React.ComponentProps<
      typeof QuickFixPanel
    >['lines']
    renderPanel(false, undefined, { lines })
    expect(close).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /^Geometry/ }))
    expect(close).toHaveBeenCalledOnce()
  })

  it('waits for the edits before it decides that a photo is no scan', () => {
    const props = { hasSelection: true, selectionCount: 1, cropping: false, film: true }
    const panel = (more: Partial<React.ComponentProps<typeof QuickFixPanel>>) => (
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <QuickFixPanel
            {...props}
            photo={photo('JPEG')}
            quickFixState={null}
            onQuickFixChange={vi.fn()}
            onQuickFixGroupReset={vi.fn()}
            onQuickFixGlobalReset={vi.fn()}
            previewBusy={false}
            {...more}
          />
        </MemoryRouter>
      </QueryClientProvider>
    )
    const { rerender } = render(panel({}))
    rerender(panel({ quickFixState: createDefaultQuickFixState(), scan: true }))
    expect(screen.getByRole('tab', { name: 'Develop' })).toHaveAttribute('aria-selected', 'true')
  })

  it.each([true, false])('keeps the keyboard when cropping ends (compact: %s)', (compact) => {
    const bar = (active: boolean) => (
      <CropBar
        draft={createCropDraft('a', createDefaultQuickFixState().crop, 1.5)}
        onChange={vi.fn()}
        onCancel={vi.fn()}
        onDone={vi.fn()}
        active={active}
        disabled={false}
        cropped
        fixed={!compact}
      />
    )
    const { rerender } = render(bar(true))
    screen.getByRole('button', { name: 'Done' }).focus()
    rerender(bar(false))
    expect(screen.getByRole('button', { name: 'Change crop' })).toHaveFocus()
  })

  it('gives the keyboard to the frame, but does not take it from a control', () => {
    const frame = (
      <CropFrame
        width={300}
        height={200}
        draft={createCropDraft('a', createDefaultQuickFixState().crop, 1.5)}
        onChange={vi.fn()}
      />
    )
    const { unmount } = render(frame)
    expect(screen.getByTestId('crop-frame')).toHaveFocus()
    unmount()
    render(<button type="button">1:1</button>)
    screen.getByRole('button', { name: '1:1' }).focus()
    render(frame)
    expect(screen.getByRole('button', { name: '1:1' })).toHaveFocus()
  })

  it.each([true, false])('has the versions beside the reset (compact: %s)', (compact) => {
    const versions = { projectId: 'p', photoId: 'a', onApply: vi.fn() }
    renderPanel(compact, undefined, { photo: photo('JPEG'), versions })
    for (const part of ['Develop', 'Looks', 'Light']) {
      openTab(part)
      const versionButton = screen.getByRole('button', { name: 'Versions' })
      const reset = screen.getByRole('button', { name: 'Reset all' })
      expect(versionButton).toAppearBefore(reset)
      const tab = screen.getByRole('tab', { name: part })
      if (compact) expect(tab).toAppearBefore(versionButton)
      else expect(reset).toAppearBefore(tab)
    }
    const button = screen.getByRole('button', { name: 'Versions' })
    if (compact) expect(screen.getByTestId('quickfix-exposure-slider')).toAppearBefore(button)
    fireEvent.click(button)
    expect(screen.getByLabelText(/Save the edits as a version/)).toBeInTheDocument()
  })

  it.each([true, false])('keeps the crop in the panel (compact: %s)', (compact) => {
    const crop = {
      draft: createCropDraft('a', createDefaultQuickFixState().crop, 1.5),
      onChange: vi.fn(),
      onCancel: vi.fn(),
      onDone: vi.fn(),
    }
    const { unmount } = renderPanel(compact, vi.fn(), { crop })
    openTab('Crop')
    // The first change starts it.
    fireEvent.click(screen.getByRole('button', { name: '1:1' }))
    expect(crop.onChange).toHaveBeenCalledWith(expect.objectContaining({ ratioId: '1:1' }))
    unmount()

    window.localStorage.clear()
    renderPanel(compact, vi.fn(), { crop, cropping: true })
    expect(screen.getByRole('tab', { name: 'Crop' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Done' })).toBeInTheDocument()
    expect(crop.onDone).not.toHaveBeenCalled()
    // Whatever is not possible now keeps its place, so that nothing below it moves.
    expect(screen.getByRole('button', { name: 'Auto crop & align' })).toBeDisabled()
    openTab('Light')
    expect(crop.onDone).toHaveBeenCalledTimes(1)
  })

  it.each([true, false])('keeps "Done" below what scrolls (compact: %s)', (compact) => {
    const crop = {
      draft: createCropDraft('a', createDefaultQuickFixState().crop, 1.5),
      onChange: vi.fn(),
      onCancel: vi.fn(),
      onDone: vi.fn(),
    }
    const { container, unmount } = renderPanel(compact, vi.fn(), { crop })
    const outside = (name: string) =>
      !container
        .querySelector('#workspace-edit-tools')!
        .contains(screen.getByRole('button', { name }))
    openTab('Crop')
    // The bar is there before the frame is, so the tools keep their height.
    expect(outside('Crop photo')).toBe(true)
    unmount()
    renderPanel(compact, vi.fn(), { crop, cropping: true })
    const bar = within(screen.getByRole('group', { name: 'Crop' }))
    fireEvent.click(bar.getByRole('button', { name: 'Reset' }))
    expect(crop.onChange).toHaveBeenCalled()
    fireEvent.click(bar.getByRole('button', { name: 'Cancel' }))
    expect(crop.onCancel).toHaveBeenCalled()
    fireEvent.click(bar.getByRole('button', { name: 'Done' }))
    expect(crop.onDone).toHaveBeenCalled()
  })

  it.each([
    [290, 32, false],
    [440, 32, false],
    [440, 16, true],
  ])('covers no tools with the bar on a phone: %s px, text %s px', (height, text, fixed) => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      }
    )
    const size = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(height)
    document.documentElement.style.fontSize = `${text}px`
    try {
      const { container } = renderPanel(true)
      openTab('Crop')
      const tools = container.querySelector('#workspace-edit-tools')!
      const bar = screen.getByRole('group', { name: 'Crop' })
      expect(tools.contains(bar)).toBe(!fixed)
      // Then the parts, the tools and the bar scroll together.
      expect(tools.classList.contains('overflow-y-auto')).toBe(fixed)
      expect(tools.parentElement!.classList.contains('overflow-y-auto')).toBe(!fixed)
      expect(bar.classList.contains('sticky')).toBe(fixed)
      const angle = screen.getByRole('slider', { name: 'Angle' })
      expect(angle.compareDocumentPosition(bar)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    } finally {
      document.documentElement.style.fontSize = ''
      size.mockRestore()
      vi.unstubAllGlobals()
    }
  })

  it.each([true, false])('begins every part and photo at its top (compact: %s)', (compact) => {
    const tools = () => document.querySelector('#workspace-edit-tools')!
    const { rerender } = renderPanel(compact, undefined, { photo: photo('JPEG') })
    tools().scrollTop = 200
    openTab('Color')
    expect(tools().scrollTop).toBe(0)
    tools().scrollTop = 200
    const panel = (id: string) => (
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <QuickFixPanel
            compact={compact}
            hasSelection
            selectionCount={1}
            cropping={false}
            photo={{ id, type: 'JPEG' }}
            quickFixState={createDefaultQuickFixState()}
            onQuickFixChange={vi.fn()}
            onQuickFixGroupReset={vi.fn()}
            onQuickFixGlobalReset={vi.fn()}
            previewBusy={false}
          />
        </MemoryRouter>
      </QueryClientProvider>
    )
    rerender(panel('a'))
    expect(tools().scrollTop).toBe(200)
    rerender(panel('b'))
    expect(tools().scrollTop).toBe(0)
  })

  it('never calls a photo finished that may be a scan', () => {
    renderPanel(false, undefined, { photo: photo('JPEG'), film: true })
    openTab('Develop')
    expect(screen.getByText('Is this a scan? Then develop it here.')).toBeInTheDocument()
    expect(screen.queryByText(/finished/)).toBeNull()
  })

  it.each([true, false])('turns on the tools for a scan of film (compact: %s)', (compact) => {
    const onUseAnalogTools = vi.fn()
    renderPanel(compact, undefined, { photo: photo('JPEG'), onUseAnalogTools })
    openTab('Develop')
    fireEvent.click(screen.getByRole('button', { name: 'Turn on Analog photography' }))
    expect(onUseAnalogTools).toHaveBeenCalledOnce()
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

  it('opens every tool of the bar with a full touch target (SPACE-2)', () => {
    renderPanel(true)
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab)
      const tools = screen.queryByRole('group', { name: 'Tools' })?.querySelectorAll('button') ?? []
      for (const button of tools) {
        expect(button).toHaveClass('h-control', 'min-w-control', 'flex-shrink-0')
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
    fireEvent.click(screen.getByRole('button', { name: 'Auto crop & align' }))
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

  it.each([false, true])('previews a look and resets it like None (compact: %s)', (compact) => {
    const state = createDefaultQuickFixState()
    state.exposure.exposure = 1
    state.look = {
      id: 'a',
      name: 'Evening',
      strength: 0.5,
      adjustments: { clarity: { amount: 1 } },
    }
    const onApplyLook = vi.fn()
    const onLiveStateChange = vi.fn()
    renderPanel(compact, undefined, { quickFixState: state, onApplyLook, onLiveStateChange })
    openTab('Looks changed')
    const eye = screen.getByRole('button', { name: 'Hold to show the photo without looks' })
    fireEvent.keyDown(eye, { key: ' ' })
    expect(onLiveStateChange).toHaveBeenLastCalledWith({ ...state, look: null })
    fireEvent.keyUp(eye, { key: ' ' })
    expect(onLiveStateChange).toHaveBeenLastCalledWith(null)
    expect(onApplyLook).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reset looks' }))
    expect(onApplyLook).toHaveBeenCalledWith(null)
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

    it('says that a look takes the colors, also for toning, and offers to remove it', () => {
      const state = openColor(true, (edits) => {
        edits.look = {
          id: 'mono',
          name: 'Mono',
          strength: 0.8,
          adjustments: { blackWhite: { enabled: true } },
        }
      })
      const note = () => screen.queryByText(/The look “Mono” takes 80% of the colors/)
      expect(note()).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /^Grading/ }))
      expect(note()).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Remove the look' }))
      expect(state.current.look).toBeNull()
      expect(state.current.blackWhite.enabled).toBe(false)
      expect(note()).toBeNull()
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

  it('makes one step of a drag with each slider, which then loses the focus', () => {
    const onQuickFixChange = vi.fn()
    const { container } = renderPanel(false, undefined, { onQuickFixChange })
    const moved = new Set<string>()
    for (const tab of screen.getAllByRole('tab')) {
      fireEvent.click(tab)
      for (const closed of screen.queryAllByRole('button', { expanded: false }))
        if (closed.getAttribute('aria-haspopup') === null) fireEvent.click(closed)
      for (const slider of container.querySelectorAll<HTMLInputElement>('input[type="range"]')) {
        const name = slider.getAttribute('aria-label')!
        // The angle turns the frame, which is one step when the crop is done.
        if (slider.disabled || name === 'Angle') continue
        onQuickFixChange.mockClear()
        act(() => slider.focus())
        fireEvent.pointerDown(slider, { pointerId: 1 })
        fireEvent.change(slider, { target: { value: slider.value === '50' ? '20' : '50' } })
        fireEvent.pointerUp(slider, { pointerId: 1 })
        expect(slider).not.toHaveFocus()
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
    const copy = all.getByRole('button', { name: 'Copy edits' })
    const paste = all.getByRole('button', { name: 'Paste edits' })
    expect(copy).toHaveTextContent('Copy')
    expect(copy).toHaveAttribute('title', 'Copy edits (C)')
    expect(paste).toHaveTextContent('Paste')
    fireEvent.click(copy)
    expect(onCopyEdits).toHaveBeenCalledOnce()
    // Nothing was copied before, and the tooltip says so.
    expect(paste).toBeDisabled()
    expect(paste).toHaveAttribute('title', 'Copy the edits of a photo first.')
    expect(all.getByRole('button', { name: 'Reset all' })).toBeEnabled()
  })

  it('says why there is nothing to copy', () => {
    const copy = () => screen.getByRole('button', { name: 'Copy edits' })
    const { unmount } = renderPanel(false)
    expect(copy()).toHaveAttribute('title', 'There are no edits to copy.')
    unmount()
    const painted = createDefaultQuickFixState()
    painted.layers = [
      {
        ...{ id: 'a', name: 'Sky', enabled: true, opacity: 1 },
        ...{ mask: [createMaskPart('brush')], look: createLayerLook() },
      },
    ]
    renderPanel(false, undefined, { quickFixState: painted })
    expect(copy()).toBeDisabled()
    expect(copy()).toHaveAttribute('title', 'Painted layers cannot be copied.')
  })

  it.each([true, false])('says how many photos a change applies to (compact: %s)', (compact) => {
    const several = { selectionCount: 3, onApplyToSelectionChange: vi.fn() }
    const { unmount } = renderPanel(compact, undefined, several)
    expect(screen.getByRole('switch', { name: 'Edit all 3 selected photos' })).not.toBeChecked()
    // Once is enough.
    expect(screen.queryByText(/^Changes apply/)).toBeNull()
    if (!compact) expect(screen.getByRole('button', { name: 'Reset all' })).toBeEnabled()
    unmount()

    renderPanel(compact, undefined, { ...several, applyToSelection: true, editedCount: 3 })
    expect(screen.getByRole('switch', { name: 'Edit all 3 selected photos' })).toBeChecked()
    expect(screen.queryByText(/^Changes apply/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reset all' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reset 3 photos' })).toBeInTheDocument()
    cleanup()

    // The open photo is none of the selected ones, and changes with them.
    renderPanel(compact, undefined, { ...several, applyToSelection: true, editedCount: 4 })
    expect(screen.getByText('Changes apply to 4 photos.')).toBeInTheDocument()
  })
})
