import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import type { FilmAnalysis } from '../../../../shared/api/assets'
import type { EditBatch } from '../../edits/projectEdits'
import type { LocalEdits } from '../../layers/useLocalEdits'
import {
  copyChangedGroups,
  createDefaultQuickFixState,
  hasLook,
  quickFixStateFromApi,
  quickFixStateToPayload,
  withFraming,
  withoutLook,
  type QuickFixState,
} from '../../quickFixState'
import {
  FilmTool,
  FilmToolContext,
  openFilmTool,
  useFindFrame,
  type FilmToolProps,
} from '../FilmTool'
import { profilesFor, startFilm, withProfile } from '../profiles'
import { useFilmDeveloper, withAnalysis } from '../useFilmDeveloper'

const RECT = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }
const found: FilmAnalysis = {
  kind: 'color',
  black: [0.86, 0.6, 0.42],
  white: [0.35, 0.21, 0.13],
  brightness: 0.1,
  temperature: 0.2,
  tint: 0,
  crop: { rotation: 1.2, rect: RECT },
}
const developed = (changes = {}): QuickFixState => {
  const state = withAnalysis(createDefaultQuickFixState(), found, 'all')
  return { ...state, film: { ...state.film!, ...changes } }
}

describe('development', () => {
  it('starts with what was found and keeps what was chosen', () => {
    const first = developed()
    expect(first.film).toMatchObject({ kind: 'color', brightness: 0.1, profile: 'lab' })
    expect(first.crop).toMatchObject({ rotation: 1.2, rect: RECT })

    const chosen = { ...withProfile(first.film!, 'cinema'), contrast: 0.4 }
    expect(startFilm(found, chosen)).toMatchObject({ profile: 'cinema', contrast: 0.4 })
    // A profile for color film does not suit black and white film.
    const bw = startFilm({ ...found, kind: 'bw' }, chosen)
    expect(bw).toMatchObject({ profile: 'bw-normal', contrast: 0.4 })
    expect(profilesFor('bw').every(({ kinds }) => kinds.includes('bw'))).toBe(true)
  })

  it('replaces a crop only on request', () => {
    const own = createDefaultQuickFixState()
    own.crop = { rotation: 0, aspectRatio: null, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } }
    expect(withAnalysis(own, found, 'all').crop).toEqual(own.crop)
    const framed = withAnalysis(own, found, 'frame')
    expect(framed.crop.rect).toEqual(RECT)
    expect(framed.film).toBeNull()
  })

  it('is stored with the edits, and stays with its scan', () => {
    const state = developed()
    expect(quickFixStateFromApi(quickFixStateToPayload(state))).toEqual(state)
    expect(quickFixStateFromApi({ film: { kind: 'x' } })?.film ?? null).toBeNull()
    expect(hasLook(state)).toBe(false)
    // It is compared with the scan.
    expect(withoutLook(state)).toMatchObject({ film: null, crop: state.crop })
    expect(withFraming(createDefaultQuickFixState(), state).film).toEqual(state.film)

    const other = developed({ black: [0.7, 0.5, 0.3] })
    const brighter = { ...state, film: { ...state.film!, brightness: 0.5 } }
    expect(copyChangedGroups(state, brighter, other).film).toEqual({
      ...other.film,
      brightness: 0.5,
    })
  })
})

describe('useFilmDeveloper', () => {
  const setup = (
    analyze: (ids: string[]) => Promise<Record<string, FilmAnalysis>>,
    states: Record<string, QuickFixState> = {}
  ) => {
    const apply = vi.fn<(states: EditBatch) => void>()
    const notify = vi.fn()
    const pushStep = vi.fn()
    const { result } = renderHook(() =>
      useFilmDeveloper({
        analyze,
        statesRef: { current: new Map(Object.entries(states)) },
        apply,
        inOrder: (task) => void task(),
        notify,
        pushStep,
      })
    )
    return { result, apply, notify, pushStep }
  }

  it('develops a roll in one step that can be undone', async () => {
    const analyze = vi.fn(async (ids: string[]) =>
      Object.fromEntries(ids.filter((id) => id !== '3').map((id) => [id, found]))
    )
    const { result, apply, notify, pushStep } = setup(analyze)
    const ids = Array.from({ length: 30 }, (_, index) => String(index))
    await act(async () => result.current.develop(ids))
    expect(analyze.mock.calls.length).toBeGreaterThan(1)
    expect(apply).toHaveBeenCalledTimes(1)
    expect(Object.keys(apply.mock.calls[0][0].recipes)).toHaveLength(29)
    expect(notify.mock.calls[0][0].message).toContain('1 photo could not be analysed')
    expect(result.current.progress).toBeNull()

    expect(pushStep).toHaveBeenCalledTimes(1)
    pushStep.mock.calls[0][0].undo()
    expect(apply.mock.calls[1][0].first?.state.film).toBeNull()
  })

  it('keeps undo for cropped scans and retries only missing scans with the same settings', async () => {
    const analyze = vi
      .fn()
      .mockResolvedValueOnce({ a: found, b: { ...found, crop: null } })
      .mockResolvedValueOnce({ c: found })
    const { result, apply, notify, pushStep } = setup(analyze)
    await act(async () => result.current.develop(['a', 'b', 'c'], 'color', 'frame'))
    const notice = notify.mock.lastCall![0]
    expect(notice.failed).toBe(true)
    expect(notice.message).toMatch(/1 photo cropped.*1 photo could not be analysed/)
    expect(notice.step).toBe(pushStep.mock.lastCall![0])
    notice.step.undo()
    expect(apply.mock.lastCall![0]).toEqual({
      recipes: { a: {} },
      first: { id: 'a', state: createDefaultQuickFixState() },
    })
    notice.step.redo()

    await act(async () => notice.retry())
    expect(analyze).toHaveBeenLastCalledWith(['c'], 'color')
    expect(apply.mock.lastCall![0].first).toMatchObject({
      id: 'c',
      state: { film: null, crop: { rect: RECT } },
    })
    expect(notify.mock.lastCall![0].failed).toBeFalsy()
    expect(result.current.progress).toBeNull()
  })

  it('tells a crop that fits from a scan without an edge', async () => {
    const fits = setup(async () => ({ a: found }), { a: developed() })
    await act(async () => fits.result.current.develop(['a'], 'color', 'frame'))
    expect(fits.apply).not.toHaveBeenCalled()
    expect(fits.notify.mock.calls[0][0].message).toBe('The crop fits already.')

    const none = setup(async () => ({ a: { ...found, crop: null } }), { a: developed() })
    await act(async () => none.result.current.develop(['a'], 'color', 'frame'))
    expect(none.notify.mock.calls[0][0].message).toBe('No edge was found around the picture.')

    const own = developed()
    own.crop = { rotation: 0, aspectRatio: null, rect: { x: 0, y: 0, width: 0.5, height: 0.5 } }
    const cropped = setup(async () => ({ a: found }), { a: own })
    await act(async () => cropped.result.current.develop(['a'], 'color', 'frame'))
    const { message, step } = cropped.notify.mock.calls[0][0]
    expect(message).toBe('Cropped to the picture, in place of your crop.')
    step.undo()
    expect(cropped.apply.mock.lastCall![0].first?.state).toEqual(own)
  })

  it('says when nothing could be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result, apply, notify } = setup(() => Promise.reject(new Error('offline')))
    await act(async () => result.current.develop(['a']))
    expect(apply).not.toHaveBeenCalled()
    expect(notify.mock.calls[0][0].message).toContain('check your connection')
    vi.mocked(console.error).mockRestore()
    expect(notify.mock.lastCall![0]).toMatchObject({ failed: true, retry: expect.any(Function) })
    expect(notify.mock.lastCall![0].step).toBeUndefined()
  })
})

const toolProps = (changes: Partial<FilmToolProps> = {}): FilmToolProps => ({
  state: createDefaultQuickFixState(),
  source: null,
  selectionCount: 1,
  forSelection: true,
  busy: false,
  onDevelop: vi.fn(),
  countUndeveloped: () => 1,
  onDevelopAll: vi.fn(),
  onChange: vi.fn(),
  onLive: vi.fn(),
  local: { tool: null, working: false, selectTool: vi.fn() } as unknown as LocalEdits,
  cropping: false,
  countOthers: () => 0,
  onUseForOthers: vi.fn(),
  asked: 0,
  ...changes,
})
/** Stands for the tool that crops. */
function FindFrame() {
  const find = useFindFrame()
  return find ? <button onClick={find}>Auto</button> : null
}
const tool = (props: FilmToolProps | null) => (
  <FilmToolContext.Provider value={props}>
    <FilmTool />
    <FindFrame />
  </FilmToolContext.Provider>
)
const group = () => screen.getByRole('button', { name: /^Film development/ })
const button = (name: string) => screen.getByRole('button', { name })

describe('FilmTool', () => {
  beforeEach(() => localStorage.clear())

  it('takes one line for photos that are not film, and remembers who opens it', () => {
    const countUndeveloped = vi.fn(() => 36)
    const props = toolProps({ selectionCount: 3, countUndeveloped })
    const { unmount } = render(tool(props))
    expect(group()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Auto' })).toBeNull()

    fireEvent.click(group())
    fireEvent.click(screen.getByRole('radio', { name: 'B&W' }))
    expect(countUndeveloped).not.toHaveBeenCalled()
    fireEvent.click(button('Develop 3 photos'))
    expect(props.onDevelop).toHaveBeenCalledWith('bw')

    unmount()
    render(tool(toolProps()))
    expect(button('Develop photo')).toBeInTheDocument()
  })

  it('is open for developed scans, however the others are shown', () => {
    const { rerender } = render(tool(toolProps()))
    rerender(tool(toolProps({ state: developed() })))
    expect(group()).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(group())
    rerender(tool(toolProps()))
    rerender(tool(toolProps({ state: developed() })))
    expect(group()).toHaveAttribute('aria-expanded', 'false')
  })

  it('opens with its key', () => {
    const { rerender } = render(tool(toolProps()))
    openFilmTool(createDefaultQuickFixState())
    rerender(tool(toolProps({ asked: 1 })))
    expect(group()).toHaveAttribute('aria-expanded', 'true')
  })

  it('develops all shown scans', () => {
    openFilmTool(null)
    const props = toolProps({ countUndeveloped: () => 36 })
    render(tool(props))
    fireEvent.click(button('Develop all 36 photos shown'))
    expect(props.onDevelopAll).toHaveBeenCalled()
  })

  it('finds the frame of a developed scan', () => {
    const props = toolProps({ state: developed() })
    render(tool(props))
    fireEvent.click(button('Auto'))
    expect(props.onDevelop).toHaveBeenCalledWith('color', 'frame')
  })

  it('shows a slider at once and saves it when it rests', () => {
    vi.useFakeTimers()
    const state = developed()
    const props = toolProps({ state })
    const { rerender } = render(tool(props))
    const slider = screen.getByRole('slider', { name: 'Room in the highlights' })
    fireEvent.change(slider, { target: { value: '50' } })
    expect(props.onLive).toHaveBeenLastCalledWith(
      expect.objectContaining({ film: expect.objectContaining({ whites: 0.5 }) })
    )
    expect(props.onChange).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1000))
    const [update] = vi.mocked(props.onChange).mock.calls[0]
    expect(update(state).film).toMatchObject({ whites: 0.5, temperature: 0.2 })
    expect(props.onLive).toHaveBeenLastCalledWith(null)

    // Moving on to the next photo does not lose the change, or give it to that photo.
    fireEvent.change(slider, { target: { value: '20' } })
    const next = toolProps({ state: developed({ whites: -0.3 }) })
    rerender(tool(next))
    expect(slider).toHaveValue('-30')
    act(() => void vi.advanceTimersByTime(1000))
    expect(props.onChange).toHaveBeenCalledTimes(2)
    expect(next.onChange).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('saves a held slider for its own photo, and gives nothing to the next one', () => {
    const of = (assetId: string, changes: Partial<FilmToolProps>) => {
      const props = toolProps(changes)
      return { ...props, local: { ...props.local, source: { url: '', assetId } } }
    }
    const state = developed()
    const props = of('a', { state })
    const { rerender } = render(tool(props))
    const slider = screen.getByRole('slider', { name: 'Room in the highlights' })
    fireEvent.pointerDown(slider, { pointerId: 1 })
    fireEvent.change(slider, { target: { value: '50' } })
    const next = of('b', { state: developed({ whites: -0.3 }) })
    rerender(tool(next))
    const [update] = vi.mocked(props.onChange).mock.calls[0]
    expect(update(state).film).toMatchObject({ whites: 0.5 })
    fireEvent.change(slider, { target: { value: '70' } })
    fireEvent.pointerUp(slider, { pointerId: 1 })
    expect(slider).toHaveValue('-30')
    expect(props.onChange).toHaveBeenCalledTimes(1)
    expect(next.onLive).not.toHaveBeenCalledWith(expect.anything())
    expect(next.onChange).not.toHaveBeenCalled()
  })

  it('always shows how to pick black and white, and stops when it is closed', () => {
    const props = toolProps({ state: developed() })
    const { rerender, unmount } = render(tool(props))
    fireEvent.click(button('Pick black'))
    expect(props.local.selectTool).toHaveBeenCalledWith({ type: 'film', end: 'black' })
    const local = { ...props.local, tool: { type: 'film', end: 'black' } } as LocalEdits
    rerender(tool({ ...props, local }))
    expect(button('Pick black')).toHaveAttribute('aria-pressed', 'true')
    // The hint about the edge stays while it is needed.
    expect(screen.getByRole('status')).toHaveTextContent(/should be black.*clear edge of the film/)
    unmount()
    expect(props.local.selectTool).toHaveBeenLastCalledWith(null)
  })

  it('says whether a roll or the chosen photos get the development', () => {
    const props = toolProps({ state: developed(), countOthers: () => 5, forSelection: false })
    const { rerender } = render(tool(props))
    fireEvent.click(button('Use for the whole roll (5 others)'))
    expect(props.onUseForOthers).toHaveBeenCalled()
    rerender(tool({ ...props, forSelection: true, selectionCount: 6 }))
    expect(button('Use this development for 5 others')).toBeInTheDocument()
  })

  it('leaves brightness and colors to the other parts, and keeps those of old photos', () => {
    const { rerender } = render(tool(toolProps({ state: developed() })))
    const sliders = screen.getAllByRole('slider').map((slider) => slider.getAttribute('aria-label'))
    expect(sliders).toEqual(['Room in the shadows', 'Room in the highlights'])
    expect(screen.queryByRole('button', { name: 'Remove contrast and saturation' })).toBeNull()

    const state = developed({ contrast: 0.4, saturation: 1.3 })
    // They are still stored, and still in the photo.
    expect(quickFixStateFromApi(quickFixStateToPayload(state))?.film).toEqual(state.film)
    const props = toolProps({ state })
    rerender(tool(props))
    fireEvent.click(button('Remove contrast and saturation'))
    const [update] = vi.mocked(props.onChange).mock.calls[0]
    expect(update(state).film).toEqual({ ...state.film, contrast: 0, saturation: 1 })
  })

  it('offers films first, and print styles behind one line', () => {
    const props = toolProps({ state: developed() })
    render(tool(props))
    expect(screen.queryByRole('radio', { name: 'Cinema' })).toBeNull()
    // The line says which of them the photo has.
    expect(button('Print style Lab print')).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('radio', { name: 'Classic 400' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: 'Warm 200' }))
    const [update] = vi.mocked(props.onChange).mock.calls[0]
    expect(update(props.state!).film).toMatchObject({ profile: 'film-gold-200', temperature: 0.2 })
    fireEvent.click(button('Print style Lab print'))
    expect(screen.getByRole('radio', { name: 'Cinema' })).toBeInTheDocument()

    // Tab stops once in each group, and the arrow keys choose.
    const films = within(screen.getByRole('radiogroup', { name: 'Film' })).getAllByRole('radio')
    expect(films.map((film) => film.tabIndex)).toEqual([0, ...films.slice(1).map(() => -1)])
    films[0].focus()
    fireEvent.keyDown(films[0], { key: 'ArrowRight' })
    expect(films[1]).toHaveFocus()
    expect(props.onChange).toHaveBeenCalledTimes(2)
    fireEvent.keyDown(films[1], { key: 'ArrowLeft' })
    fireEvent.keyDown(films[0], { key: 'ArrowUp' })
    expect(films.at(-1)).toHaveFocus()
    expect(screen.getByRole('radio', { name: 'Lab print' })).toHaveAttribute('tabindex', '0')
  })
})
