import { act, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { vi } from 'vitest'
import type { FilmAnalysis } from '../../../../shared/api/assets'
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
  FindFrameButton,
  openFilmTool,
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
  const setup = (analyze: (ids: string[]) => Promise<Record<string, FilmAnalysis>>) => {
    const apply = vi.fn()
    const notify = vi.fn()
    const pushStep = vi.fn()
    const { result } = renderHook(() =>
      useFilmDeveloper({
        analyze,
        statesRef: { current: {} },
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
    expect(Object.keys(apply.mock.calls[0][0])).toHaveLength(29)
    expect(notify.mock.calls[0][0].message).toContain('1 photo could not be analysed')
    expect(result.current.progress).toBeNull()

    expect(pushStep).toHaveBeenCalledTimes(1)
    pushStep.mock.calls[0][0].undo()
    expect(apply.mock.calls[1][0]['0'].film).toBeNull()
  })

  it('says when nothing could be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { result, apply, notify } = setup(() => Promise.reject(new Error('offline')))
    await act(async () => result.current.develop(['a']))
    expect(apply).not.toHaveBeenCalled()
    expect(notify.mock.calls[0][0].message).toContain('check your connection')
    vi.mocked(console.error).mockRestore()
  })
})

const toolProps = (changes: Partial<FilmToolProps> = {}): FilmToolProps => ({
  state: createDefaultQuickFixState(),
  source: null,
  selectionCount: 1,
  forSelection: true,
  busy: false,
  onDevelop: vi.fn(),
  undeveloped: 1,
  onDevelopAll: vi.fn(),
  onChange: vi.fn(),
  onLive: vi.fn(),
  local: { tool: null, working: false, selectTool: vi.fn() } as unknown as LocalEdits,
  cropping: false,
  others: 0,
  onUseForOthers: vi.fn(),
  asked: 0,
  ...changes,
})
const tool = (props: FilmToolProps | null) => (
  <FilmToolContext.Provider value={props}>
    <FilmTool />
    <FindFrameButton />
  </FilmToolContext.Provider>
)
const group = () => screen.getByRole('button', { name: /^Film development/ })
const button = (name: string) => screen.getByRole('button', { name })

describe('FilmTool', () => {
  beforeEach(() => localStorage.clear())

  it('offers to develop, and remembers who closes it', () => {
    const props = toolProps({ selectionCount: 3 })
    const { unmount } = render(tool(props))
    expect(group()).toHaveAttribute('aria-expanded', 'true')
    expect(screen.queryByRole('button', { name: 'Crop to the film frame' })).toBeNull()

    fireEvent.click(screen.getByRole('radio', { name: 'B&W' }))
    fireEvent.click(button('Develop 3 photos'))
    expect(props.onDevelop).toHaveBeenCalledWith('bw')

    fireEvent.click(group())
    unmount()
    render(tool(toolProps()))
    expect(group()).toHaveAttribute('aria-expanded', 'false')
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
    const props = toolProps({ undeveloped: 36 })
    render(tool(props))
    fireEvent.click(button('Develop all 36 photos shown'))
    expect(props.onDevelopAll).toHaveBeenCalled()
  })

  it('finds the frame of a developed scan', () => {
    const props = toolProps({ state: developed() })
    render(tool(props))
    fireEvent.click(button('Crop to the film frame'))
    expect(props.onDevelop).toHaveBeenCalledWith('color', 'frame')
  })

  it('shows a slider at once and saves it when it rests', () => {
    vi.useFakeTimers()
    const state = developed()
    const props = toolProps({ state })
    const { rerender } = render(tool(props))
    expect(screen.queryByRole('slider')).toBeNull()
    fireEvent.click(button('Black and white of the film'))
    const slider = screen.getByRole('slider', { name: 'Room in the shadows' })
    fireEvent.change(slider, { target: { value: '50' } })
    expect(props.onLive).toHaveBeenLastCalledWith(
      expect.objectContaining({ film: expect.objectContaining({ blacks: 0.5 }) })
    )
    expect(props.onChange).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1000))
    const [update] = vi.mocked(props.onChange).mock.calls[0]
    expect(update(state).film).toMatchObject({ blacks: 0.5, temperature: 0.2 })
    expect(props.onLive).toHaveBeenLastCalledWith(null)

    // Moving on to the next photo does not lose the change, or give it to that photo.
    fireEvent.change(slider, { target: { value: '20' } })
    const next = toolProps({ state: developed({ blacks: -0.3 }) })
    rerender(tool(next))
    expect(slider).toHaveValue('-30')
    act(() => void vi.advanceTimersByTime(1000))
    expect(props.onChange).toHaveBeenCalledTimes(2)
    expect(next.onChange).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('leaves brightness, contrast and colors to the tools for them', () => {
    render(tool(toolProps({ state: developed() })))
    fireEvent.click(button('Black and white of the film'))
    const sliders = screen.getAllByRole('slider').map((slider) => slider.getAttribute('aria-label'))
    expect(sliders).toEqual(['Room in the shadows', 'Room in the highlights'])
    expect(screen.queryByRole('button', { name: 'Remove them' })).toBeNull()
  })

  it('can take back the contrast that earlier versions had here', () => {
    const state = developed({ contrast: 0.4, saturation: 1.3 })
    const props = toolProps({ state })
    render(tool(props))
    fireEvent.click(button('Remove them'))
    const [update] = vi.mocked(props.onChange).mock.calls[0]
    expect(update(state).film).toMatchObject({ contrast: 0, saturation: 1, temperature: 0.2 })
  })

  it('offers films of the kind that is on the scan', () => {
    const { rerender } = render(tool(toolProps({ state: developed() })))
    expect(screen.getByRole('radio', { name: 'Kodak Gold 200' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Kodak Tri-X 400' })).toBeNull()
    rerender(tool(toolProps({ state: developed({ kind: 'bw' }) })))
    expect(screen.getByRole('radio', { name: 'Kodak Tri-X 400' })).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: 'Kodak Gold 200' })).toBeNull()
  })
})
