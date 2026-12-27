import { fireEvent, render, screen } from '@testing-library/react'
import { useEffect, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rememberGroup } from '../components/openGroups'
import {
  BlackWhiteTool,
  ColorGradingTool,
  LevelsTool,
  PointColorTool,
} from '../components/ToneTools'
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
  ['Levels', 'Black & White', 'Color Grading', 'Point Color'].forEach((title) =>
    rememberGroup(title, true)
  )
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

it('takes black and white from the photo, for the channel that is shown', () => {
  const local = { tool: null, working: false, selectTool: vi.fn() } as unknown as LocalEdits
  show(
    (props: ToolProps<ReturnType<typeof createDefaultQuickFixState>['levels']>) => (
      <LevelsTool {...props} local={local} />
    ),
    createDefaultQuickFixState().levels
  )
  fireEvent.click(screen.getByRole('radio', { name: 'Red' }))
  fireEvent.click(screen.getByRole('button', { name: 'Pick white' }))
  expect(local.selectTool).toHaveBeenCalledWith({
    type: 'tone',
    target: { group: 'levels', channel: 'red', end: 'white' },
  })
})

describe('Black & White', () => {
  it('shows the mix only when it is on', () => {
    const state = show(BlackWhiteTool, createDefaultQuickFixState().blackWhite)
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('radio', { name: 'Black & White' }))
    slide('Blues', -50)
    expect(state.current).toMatchObject({ enabled: true, blue: -0.5, red: 0 })
  })
})

describe('Color Grading', () => {
  it('takes hue and saturation from the wheel, as one step like a slider', () => {
    const onPointerDown = vi.fn()
    const grading = createDefaultQuickFixState().colorGrading
    const state = show(ColorGradingTool, grading, { onPointerDown })
    const wheels = screen.getAllByTestId('color-wheel')
    expect(wheels).toHaveLength(4)
    const wheel = wheels[1]
    wheel.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect
    fireEvent.pointerDown(wheel, { clientX: 75, clientY: 50 })
    expect(onPointerDown).toHaveBeenCalledOnce()
    expect(state.current.midtones).toMatchObject({ hue: 90, saturation: 0.5 })
    fireEvent.pointerMove(wheel, { clientX: 50, clientY: 300, buttons: 1 })
    expect(state.current.midtones).toMatchObject({ hue: 180, saturation: 1 })
    expect(state.current.shadows).toEqual(grading.shadows)
    // The numbers are those of the wheel that was used last.
    expect(screen.getByRole('button', { name: 'Middle changed' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
    expect(screen.getByRole('slider', { name: 'Hue' })).toHaveValue('50')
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
