import { fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberGroup } from '../components/openGroups'
import { BlackWhiteTool, LevelsTool, PointColorTool } from '../components/ToneTools'
import { QuickFixCurves } from '../components/QuickFixCurves'
import type { LocalEdits } from '../layers/useLocalEdits'
import { createDefaultQuickFixState, NEW_POINT_COLOR } from '../quickFixState'

type ToolProps<T> = {
  state: T
  onChange: (updater: (prev: T) => T) => void
  disabled: boolean
  onReset: () => void
  sliderEvents: object
}

/** Shows a tool with a state of its own, and gives the newest one. */
function show<T>(Tool: (props: ToolProps<T>) => React.ReactNode, initial: T, sliderEvents = {}) {
  const latest = { current: initial }
  function Host() {
    const [state, setState] = useState(initial)
    useEffect(() => {
      latest.current = state
    }, [state])
    return (
      <Tool
        state={state}
        onChange={setState}
        disabled={false}
        onReset={() => setState(initial)}
        sliderEvents={sliderEvents}
      />
    )
  }
  render(<Host />)
  return latest
}

const slide = (name: string, value: number) =>
  fireEvent.change(screen.getByRole('slider', { name }), { target: { value } })

// On a new device, most tools are closed.
beforeEach(() =>
  ['Levels', 'Black & White', 'Point Color'].forEach((title) => rememberGroup(title, true))
)

describe('Levels', () => {
  it('marks the channels that are changed', () => {
    const { levels } = createDefaultQuickFixState()
    show(LevelsTool, { ...levels, blue: { ...levels.blue, black: 0.1 } })
    expect(screen.getByRole('radio', { name: 'Blue changed' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Red' })).toBeInTheDocument()
  })

  it('changes one channel, and keeps black below white', () => {
    const state = show(LevelsTool, createDefaultQuickFixState().levels)
    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }))
    slide('White point', 50)
    slide('Black point', 80)
    expect(state.current.blue.white).toBeCloseTo(0.5, 1)
    expect(state.current.blue.black).toBeLessThan(state.current.blue.white)
    expect(state.current.master).toEqual(createDefaultQuickFixState().levels.master)
  })
})

describe('Black & White', () => {
  it('starts with a filter, and changes the mix from there', () => {
    const { blackWhite } = createDefaultQuickFixState()
    const Tool = (props: ToolProps<typeof blackWhite>) => (
      <BlackWhiteTool
        {...props}
        onFilter={(mix) => props.onChange((prev) => ({ ...prev, ...mix }))}
      />
    )
    const state = show(Tool, { ...blackWhite, enabled: true })
    expect(screen.getByRole('radio', { name: 'None' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'Red' }))
    expect(state.current.red).toBeGreaterThan(0)
    expect(state.current.blue).toBeLessThan(-0.5)
    slide('Blues', -50)
    expect(state.current).toMatchObject({ enabled: true, blue: -0.5 })
    expect(screen.queryByRole('radio', { checked: true })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'None' }))
    expect(state.current).toEqual({ ...blackWhite, enabled: true })
  })
})

describe('Taking a tone from the photo', () => {
  const selectTool = vi.fn()
  const waiting = (tool: LocalEdits['tool']) =>
    ({ tool, working: false, error: null, selectTool }) as unknown as LocalEdits
  const { levels, curves } = createDefaultQuickFixState()
  const common = { disabled: false, onChange: vi.fn(), sliderEvents: {} }
  beforeEach(() => {
    selectTool.mockClear()
    window.localStorage.removeItem('workspace-levels-channel')
  })

  it('offers black and white of the channel, and forgets it with another channel', () => {
    const target = { group: 'levels', channel: 'master', end: 'black' } as const
    const { rerender } = render(<LevelsTool {...common} state={levels} local={waiting(null)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Pick black' }))
    expect(selectTool).toHaveBeenLastCalledWith({ type: 'tone', target })
    rerender(<LevelsTool {...common} state={levels} local={waiting({ type: 'tone', target })} />)
    expect(screen.getByRole('button', { name: 'Pick black' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('status')).toHaveTextContent('should be black')
    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }))
    expect(selectTool).toHaveBeenLastCalledWith(null)
  })

  it('closes only its own picker when a section is closed', () => {
    rememberGroup('Curves', true)
    const target = { group: 'levels', channel: 'master', end: 'black' } as const
    const local = waiting({ type: 'tone', target })
    render(
      <>
        <LevelsTool {...common} state={levels} local={local} />
        <QuickFixCurves {...common} state={curves} local={local} />
      </>
    )
    fireEvent.click(screen.getByRole('button', { name: 'Curves' }))
    expect(selectTool).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Levels' }))
    expect(selectTool).toHaveBeenCalledWith(null)
  })

  it('offers a point for the chosen curve', () => {
    rememberGroup('Curves', true)
    render(<QuickFixCurves {...common} state={curves} local={waiting(null)} />)
    fireEvent.click(screen.getByRole('button', { name: 'Red' }))
    fireEvent.click(screen.getByRole('button', { name: 'Pick a tone in the photo' }))
    const target = { group: 'curves', channel: 'red' }
    expect(selectTool).toHaveBeenLastCalledWith({ type: 'tone', target })
  })
})

describe('Point Color', () => {
  const red = { ...NEW_POINT_COLOR, saturation: 1, luminance: 0.5 }
  const local = { tool: null, working: false, selectTool: vi.fn() } as unknown as LocalEdits
  const Tool = (props: ToolProps<(typeof red)[]>) => <PointColorTool {...props} local={local} />

  it('starts with taking a color from the photo', () => {
    show<(typeof red)[]>(Tool, [])
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Take a color' }))
    expect(local.selectTool).toHaveBeenCalledWith({ type: 'point', index: null })
  })

  it('changes and removes the chosen color', () => {
    const state = show(Tool, [red, { ...red, hue: 120 }])
    expect(screen.getByRole('button', { name: 'Color 2' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Color 1' }))
    slide('Saturation', -100)
    expect(state.current.map((point) => point.saturationShift)).toEqual([-1, 0])
    fireEvent.click(screen.getByRole('button', { name: 'Remove this color' }))
    expect(state.current.map((point) => point.hue)).toEqual([120])
  })

  it('takes no more than eight', () => {
    show(Tool, Array(8).fill(red))
    expect(screen.getByRole('button', { name: 'Take a color' })).toBeDisabled()
  })
})
