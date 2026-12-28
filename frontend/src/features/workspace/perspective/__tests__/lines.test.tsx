import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { StrictMode, useState } from 'react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createShared } from '../../../../shared/hooks/useShared'
import { LinesBar, PerspectiveControls } from '../../components/PerspectiveControls'
import { EditPanelContext, type EditPanel } from '../../components/editContext'
import { createDefaultQuickFixState, type QuickFixState } from '../../quickFixState'
import { findGuides } from '../../worker/client'
import { provideGeometry, type GuideLine, type Guides } from '../geometry'
import { LinesOnPhoto, visiblePart } from '../LinesOnPhoto'
import { useLineTool } from '../useLineTool'
import { createPhotoMap } from '../../layers/photoMap'

vi.mock('../../worker/client', () => ({ findGuides: vi.fn() }))

const NOTHING_MOVES = createShared<QuickFixState | null>(null)

const CORNERS = [
  [0.05, 0],
  [0.95, 0],
  [1, 1],
  [0, 1],
]
const fromLines = (_width: number, _height: number, { lines }: Guides): object =>
  lines.length < 2 ? { problem: 'tooFewLines' } : { corners: CORNERS }
const corners_from_guides = vi.fn(fromLines)

beforeAll(() =>
  provideGeometry({
    corners_from_guides,
    covered_area: () => ({
      polygon: [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    }),
    largest_crop: () => ({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 }),
  })
)
beforeEach(() => {
  corners_from_guides.mockReset().mockImplementation(fromLines)
  vi.mocked(findGuides).mockReset()
})

const source = { url: '/photo', assetId: 'a' }
const { crop, geometry } = createDefaultQuickFixState()
const map = createPhotoMap(crop, geometry, 1.5)

/** The panel and the photo with a state of their own. */
function Editor({
  steps,
  possible = true,
  start = createDefaultQuickFixState,
}: {
  steps: (state: QuickFixState) => void
  possible?: boolean
  start?: () => QuickFixState
}) {
  const [state, setState] = useState(start)
  const tool = useLineTool({
    source,
    state,
    ratio: 1.5,
    possible,
    onOpen: () => {},
    onChange: (updater) => {
      const next = updater(state)
      setState(next)
      steps(next)
    },
  })!
  const panel = {
    live: NOTHING_MOVES,
    saved: state,
    disabled: false,
    cropping: false,
    sliderEvents: {},
    slideWhole: (updater: (state: QuickFixState) => QuickFixState) => setState(updater),
  } as unknown as EditPanel
  return (
    <EditPanelContext.Provider value={panel}>
      <PerspectiveControls tool={tool} />
      {tool.active ? <LinesBar tool={tool} disabled={false} fixed /> : null}
      {tool.active ? (
        <LinesOnPhoto
          tool={tool}
          map={map}
          width={600}
          height={400}
          crop={{ x: 0, y: 0, width: 1, height: 1 }}
          image={null}
        />
      ) : null}
    </EditPanelContext.Provider>
  )
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const drag = (element: Element, from: [number, number], to: [number, number]) => {
  const at = ([clientX, clientY]: [number, number]) => ({
    clientX,
    clientY,
    pointerId: 1,
    button: 0,
    isPrimary: true,
  })
  fireEvent.pointerDown(element, at(from))
  fireEvent.pointerMove(element, at(to))
  return () => fireEvent.pointerUp(element, at(to))
}

/** What a pointer at this place would hit: the handles above, or the area for drawing. */
const hit = ([x, y]: [number, number]) =>
  [...screen.getByTestId('photo-lines').querySelectorAll('button')]
    .filter(({ style }) => {
      const [left, top, width] = [style.left, style.top, style.width].map(parseFloat)
      const inside = Math.max(Math.abs(left - x), Math.abs(top - y)) <= width / 2
      return inside && style.pointerEvents !== 'none'
    })
    .sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0] ??
  screen.getByTestId('line-area')
const pull = (from: [number, number], to: [number, number]) => drag(hit(from), from, to)()

describe('lines on the photo', () => {
  it('straighten the photo as soon as there are two', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    expect(screen.getByRole('slider', { name: 'Strength' })).toBeDisabled()
    press('Vertical')
    expect(screen.getByRole('status')).toHaveTextContent('Draw two lines')

    const area = screen.getByTestId('line-area')
    drag(area, [120, 40], [90, 360])()
    expect(steps.mock.lastCall![0].geometry.corners).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('One more line')
    // Every line of this mode should become upright, whatever its slant.
    drag(area, [400, 40], [600, 90])()
    const { geometry: saved, crop: fitted } = steps.mock.lastCall![0] as QuickFixState
    expect(saved.corners).toEqual(CORNERS)
    expect(saved.guides!.lines.map(({ direction }) => direction)).toEqual(['vertical', 'vertical'])
    expect(saved.guides!.lines[0].from).toEqual([0.2, 0.1])
    expect(fitted.rect).toEqual({ x: 0.1, y: 0.1, width: 0.8, height: 0.8 })
    expect(screen.getByRole('slider', { name: 'Strength' })).toBeEnabled()
    expect(steps).toHaveBeenCalledTimes(2)

    press('Done')
    expect(screen.queryByTestId('photo-lines')).toBeNull()
    press('Change lines')
    expect(screen.getAllByRole('button', { name: /upright line \d/ })).toHaveLength(6)
  })

  it('take no taps, no second finger and no fifth line', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('Both')
    const area = screen.getByTestId('line-area')
    drag(area, [100, 100], [104, 104])()
    const finish = drag(area, [100, 100], [104, 300])
    fireEvent.pointerDown(area, { pointerId: 2, button: 0, isPrimary: false })
    finish()
    expect(steps).not.toHaveBeenCalled()
    for (let x = 100; x < 500; x += 100) drag(area, [x, 50], [x, 350])()
    expect(steps).toHaveBeenCalledTimes(4)
    drag(area, [550, 50], [550, 350])()
    expect(steps).toHaveBeenCalledTimes(4)
    expect(screen.getByRole('button', { name: '+ Upright line' })).toBeDisabled()
  })

  it('leave the photo still while an end is dragged, and show straight lines', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('+ Upright line')
    press('+ Upright line')
    steps.mockClear()
    const handle = screen.getByRole('button', { name: 'End of upright line 1' })
    const finish = drag(handle, [180, 300], [210, 330])
    expect(steps).not.toHaveBeenCalled()
    expect(screen.getByTestId('photo-grid')).toBeInTheDocument()
    finish()
    expect(steps).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('photo-grid')).toBeNull()
    const [x, y] = steps.mock.lastCall![0].geometry.guides.lines[0].to
    expect([x, y]).toEqual([expect.closeTo(0.35, 5), expect.closeTo(0.825, 5)])
  })

  it('can be placed, moved and removed with the keyboard', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('+ Level line')
    const handle = screen.getByRole('button', { name: 'Start of level line 1' })
    const lineNow = (): GuideLine => steps.mock.lastCall![0].geometry.guides.lines[0]
    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    expect(lineNow().from[1]).toBeCloseTo(0.302, 5)
    fireEvent.keyDown(handle, { key: 'ArrowDown', shiftKey: true })
    expect(lineNow().from[1]).toBeCloseTo(0.312, 5)
    fireEvent.keyDown(handle, { key: 'Delete' })
    expect(steps.mock.lastCall![0].geometry.guides).toBeNull()
  })

  it('give the keyboard to the photo at the start, and back to their button at the end', () => {
    // The button that starts it keeps its place while drawing, but cannot be seen.
    render(<style>{'.invisible { visibility: hidden }'}</style>)
    render(<Editor steps={vi.fn()} />)
    press('+ Level line')
    press('Done')
    screen.getByRole('button', { name: 'Change lines' }).focus()
    press('Change lines')
    const area = screen.getByRole('group', { name: /^Lines on the photo/ })
    expect(area).toHaveFocus()
    screen.getByRole('button', { name: 'Start of level line 1' }).focus()
    fireEvent.keyDown(document.activeElement!, { key: 'Delete' })
    expect(area).toHaveFocus()
    screen.getByRole('button', { name: 'Done' }).focus()
    press('Done')
    expect(screen.getByRole('button', { name: 'Vertical' })).toHaveFocus()
  })

  it('come back when the other direction counts again', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('Both')
    press('+ Upright line')
    press('+ Upright line')
    press('+ Level line')
    press('Vertical')
    expect(screen.queryByRole('button', { name: /level line \d/ })).toBeNull()
    press('Both')
    expect(screen.getAllByRole('button', { name: /level line \d/ })).toHaveLength(3)
  })

  it('say why they cannot be straight, and the photo stays', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('+ Upright line')
    press('+ Upright line')
    corners_from_guides.mockReturnValue({ problem: 'linesDisagree' })
    press('+ Upright line')
    expect(steps.mock.lastCall![0].geometry.corners).toEqual(CORNERS)
    expect(screen.getByRole('status')).toHaveTextContent('These lines contradict each other')
  })

  it('advise less strength only if that helps', () => {
    const lines = [0.3, 0.7].map((x): GuideLine => ({
      from: [x, 0.2],
      to: [x, 0.8],
      direction: 'vertical',
    }))
    const shown = (helps: boolean) => {
      corners_from_guides.mockImplementation((_width, _height, { strength }) =>
        strength > 0 || !helps ? { problem: 'tooStrong' } : { corners: CORNERS }
      )
      const state = createDefaultQuickFixState()
      state.geometry.guides = { mode: 'vertical', lines, strength: 1, aspect: 0 }
      const { result } = renderHook(() =>
        useLineTool({
          source,
          state,
          ratio: 1.5,
          possible: true,
          onOpen: () => {},
          onChange: () => {},
        })
      )
      return result.current!.message
    }
    expect(shown(true)).toMatch('Choose less strength')
    expect(shown(false)).toMatch('lean too much')
  })

  it('are found by themselves, or it says that there are none', async () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    vi.mocked(findGuides).mockResolvedValueOnce(null)
    press('Find lines')
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('No clear lines found')
    )
    expect(steps).not.toHaveBeenCalled()
    const lines: GuideLine[] = [0.2, 0.8].map((x) => ({
      from: [x, 0.1],
      to: [x + 0.02, 0.9],
      direction: 'vertical',
    }))
    vi.mocked(findGuides).mockResolvedValueOnce({ mode: 'auto', lines, strength: 1, aspect: 0 })
    press('Find lines')
    await waitFor(() => expect(steps).toHaveBeenCalledTimes(1))
    expect(steps.mock.lastCall![0].geometry).toMatchObject({
      corners: CORNERS,
      guides: { mode: 'auto', lines },
    })
    expect(screen.getByRole('button', { name: 'Find lines' })).toHaveAttribute(
      'aria-pressed',
      'true'
    )
  })

  it('say that they replace the angle and the sliders, in one step', async () => {
    const steps = vi.fn()
    const tilted = () => {
      const state = createDefaultQuickFixState()
      state.crop.rotation = -3.9
      state.geometry.vertical = -0.3
      return state
    }
    render(<Editor steps={steps} start={tilted} />)
    const lines: GuideLine[] = [0.2, 0.8].map((x) => ({
      from: [x, 0.1],
      to: [x, 0.9],
      direction: 'vertical',
    }))
    vi.mocked(findGuides).mockResolvedValueOnce({ mode: 'auto', lines, strength: 1, aspect: 0 })
    press('Find lines')
    await waitFor(() => expect(steps).toHaveBeenCalledTimes(1))
    const state = steps.mock.lastCall![0] as QuickFixState
    expect([state.crop.rotation, state.geometry.vertical]).toEqual([0, 0])
    expect(screen.getByRole('status')).toHaveTextContent('at 0 now')
  })

  it.each([0, 8, 20, 30])('begin at the corner of the last one, %s px beside it', (off) => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('Both')
    pull([120, 360], [110, 60])
    pull([110 + off, 60], [500, 70])
    const { lines } = (steps.mock.lastCall![0] as QuickFixState).geometry.guides!
    expect(lines.map(({ direction }) => direction)).toEqual(['vertical', 'horizontal'])
    expect(lines[0].to).toEqual([expect.closeTo(110 / 600, 4), expect.closeTo(0.15, 4)])
  })

  it('are chosen by a tap, and then their ends can be dragged', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('Both')
    pull([120, 40], [120, 360])
    pull([400, 40], [400, 360])
    const lineNow = () => (steps.mock.lastCall![0] as QuickFixState).geometry.guides!.lines
    expect(screen.getByRole('status')).toHaveTextContent('Tap a line')
    pull([125, 100], [125, 100])
    expect(steps).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('status')).toHaveTextContent('chosen line')
    pull([120, 40], [140, 60])
    expect(lineNow()).toHaveLength(2)
    expect(lineNow()[0].from).toEqual([expect.closeTo(140 / 600, 4), expect.closeTo(0.15, 4)])
    // A tap beside all lines ends that, and the same place draws again.
    pull([250, 200], [250, 200])
    pull([140, 60], [380, 60])
    expect(lineNow()).toHaveLength(3)
  })

  it('can be dragged at every end once there are four', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('Both')
    for (const x of [100, 200, 400, 500]) pull([x, 50], [x, 350])
    pull([200, 50], [220, 70])
    const { lines } = (steps.mock.lastCall![0] as QuickFixState).geometry.guides!
    expect(lines).toHaveLength(4)
    expect(lines[1].from).toEqual([expect.closeTo(220 / 600, 4), expect.closeTo(0.175, 4)])
  })

  it('can be added in the other direction, and then both count', () => {
    const steps = vi.fn()
    render(<Editor steps={steps} />)
    press('Vertical')
    press('+ Upright line')
    press('+ Level line')
    const { guides } = (steps.mock.lastCall![0] as QuickFixState).geometry
    expect(guides!.mode).toBe('both')
    expect(guides!.lines.map(({ direction }) => direction)).toEqual(['vertical', 'horizontal'])
  })

  it('end when something else is done on the photo', () => {
    const { rerender } = render(<Editor steps={vi.fn()} />)
    press('Both')
    rerender(<Editor steps={vi.fn()} possible={false} />)
    rerender(<Editor steps={vi.fn()} />)
    expect(screen.queryByTestId('photo-lines')).toBeNull()
  })
})

describe('another photo while a line is held', () => {
  const edits = (state = createDefaultQuickFixState()) => ({ a: state, b: state })
  type Edits = ReturnType<typeof edits>

  /** Two photos with edits of their own, like in the workspace. */
  function TwoPhotos({ photo, saved }: { photo: 'a' | 'b'; saved: (edits: Edits) => void }) {
    const [all, setAll] = useState(edits)
    const tool = useLineTool({
      source: { url: `/${photo}`, assetId: photo },
      state: all[photo],
      ratio: 1.5,
      possible: true,
      onOpen: () => {},
      onChange: (updater) => {
        const next = { ...all, [photo]: updater(all[photo]) }
        setAll(next)
        saved(next)
      },
    })!
    return (
      <>
        <button type="button" onClick={() => tool.addLine('vertical')}>
          Add
        </button>
        {tool.active ? (
          <LinesOnPhoto
            key={photo}
            tool={tool}
            map={map}
            width={600}
            height={400}
            crop={{ x: 0, y: 0, width: 1, height: 1 }}
            image={null}
          />
        ) : null}
      </>
    )
  }
  const begin = () => {
    const saved = vi.fn<(edits: Edits) => void>()
    const at = (photo: 'a' | 'b') => (
      <StrictMode>
        <TwoPhotos photo={photo} saved={saved} />
      </StrictMode>
    )
    const { rerender } = render(at('a'))
    press('Add')
    saved.mockClear()
    return { saved, goOn: () => rerender(at('b')) }
  }
  const linesOf = (state: QuickFixState) => state.geometry.guides?.lines ?? []

  it('saves the moved end for its own photo, once', () => {
    const { saved, goOn } = begin()
    // The line stands at 0.3 from 0.25 to 0.75.
    drag(screen.getByRole('button', { name: 'Start of upright line 1' }), [180, 100], [240, 60])
    expect(saved).not.toHaveBeenCalled()
    goOn()
    expect(saved).toHaveBeenCalledTimes(1)
    const [{ a, b }] = saved.mock.lastCall!
    expect(linesOf(a)[0].from[0]).toBeCloseTo(0.4, 2)
    expect(linesOf(a)[0].from[1]).toBeCloseTo(0.15, 2)
    expect(linesOf(a)[0].to).toEqual([0.3, 0.75])
    expect(linesOf(b)).toEqual([])
  })

  it('keeps a new line that is long enough', () => {
    const { saved, goOn } = begin()
    drag(screen.getByTestId('line-area'), [450, 80], [456, 320])
    goOn()
    expect(saved).toHaveBeenCalledTimes(1)
    expect(linesOf(saved.mock.lastCall![0].a)).toHaveLength(2)
    expect(linesOf(saved.mock.lastCall![0].b)).toEqual([])
  })

  it('drops a line that is as short as a tap', () => {
    const { saved, goOn } = begin()
    drag(screen.getByTestId('line-area'), [450, 80], [452, 95])
    goOn()
    expect(saved).not.toHaveBeenCalled()
  })
})

it('keeps the ends of a line within reach', () => {
  const [from, to] = visiblePart([0.5, -1], [0.5, 2])!
  expect(from[1]).toBeCloseTo(0.012)
  expect(to[1]).toBeCloseTo(0.988)
  expect(visiblePart([-0.5, 0.2], [-0.2, 0.8])).toBeNull()
})

it('is the same object as long as nothing changes, as the panel depends on it', () => {
  const state = createDefaultQuickFixState()
  const props = { source, state, ratio: 1.5, possible: true }
  const { result, rerender } = renderHook(() =>
    useLineTool({ ...props, onChange: () => {}, onOpen: () => {} })
  )
  const before = result.current
  rerender()
  expect(result.current).toBe(before)
  act(() => before!.open())
  expect(result.current!.active).toBe(true)
})
