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
  type QuickFixState,
} from '../../quickFixState'
import { FilmBar } from '../FilmBar'
import { FilmPanel, type FilmPanelProps } from '../FilmPanel'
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

const panelProps = (changes: Partial<FilmPanelProps>): FilmPanelProps => ({
  state: createDefaultQuickFixState(),
  source: null,
  selectionCount: 1,
  forSelection: true,
  busy: false,
  onDevelop: vi.fn(),
  onChange: vi.fn(),
  onLive: vi.fn(),
  local: { tool: null, working: false, selectTool: vi.fn() } as unknown as LocalEdits,
  cropping: false,
  onStartCrop: vi.fn(),
  onTurn: vi.fn(),
  onMirror: vi.fn(),
  onRetouch: vi.fn(),
  others: 0,
  onUseForOthers: vi.fn(),
  facts: [{ label: 'Film', value: 'Tri-X' }],
  onEditData: vi.fn(),
  ...changes,
})

describe('FilmPanel', () => {
  it('offers to develop a scan', () => {
    const props = panelProps({ selectionCount: 3 })
    render(<FilmPanel {...props} />)
    fireEvent.click(screen.getByRole('radio', { name: 'B&W' }))
    fireEvent.click(screen.getByRole('button', { name: 'Develop 3 photos' }))
    expect(props.onDevelop).toHaveBeenCalledWith('bw')
    expect(screen.getByText('Tri-X')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Film data of 3 photos' }))
    expect(props.onEditData).toHaveBeenCalled()
  })

  it('shows a slider at once and saves it when it rests', () => {
    vi.useFakeTimers()
    const state = developed()
    const props = panelProps({ state })
    const { rerender } = render(<FilmPanel {...props} />)
    const slider = screen.getByRole('slider', { name: 'Brightness' })
    fireEvent.change(slider, { target: { value: '50' } })
    expect(props.onLive).toHaveBeenLastCalledWith(
      expect.objectContaining({ film: expect.objectContaining({ brightness: 0.5 }) })
    )
    expect(props.onChange).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1000))
    const [update] = vi.mocked(props.onChange).mock.calls[0]
    expect(update(state).film).toMatchObject({ brightness: 0.5, temperature: 0.2 })
    expect(props.onLive).toHaveBeenLastCalledWith(null)

    // Moving on to the next photo does not lose the change, or give it to that photo.
    fireEvent.change(slider, { target: { value: '20' } })
    const next = panelProps({ state: developed({ brightness: -0.3 }) })
    rerender(<FilmPanel {...next} />)
    expect(slider).toHaveValue('-30')
    act(() => void vi.advanceTimersByTime(1000))
    expect(props.onChange).toHaveBeenCalledTimes(2)
    expect(next.onChange).not.toHaveBeenCalled()
    vi.useRealTimers()
  })

  it('has no color tools for black and white film', () => {
    const { rerender } = render(<FilmPanel {...panelProps({ state: developed() })} />)
    expect(screen.getByRole('slider', { name: 'Temperature' })).toBeInTheDocument()
    rerender(<FilmPanel {...panelProps({ state: developed({ kind: 'bw' }) })} />)
    expect(screen.queryByRole('slider', { name: 'Temperature' })).toBeNull()
  })
})

it('counts what is left to develop', () => {
  const props = { total: 12, progress: null, onDevelop: vi.fn(), onClose: vi.fn() }
  const { rerender } = render(<FilmBar {...props} open={12} />)
  expect(screen.getByRole('status')).toHaveTextContent('0 of 12 developed')
  fireEvent.click(screen.getByRole('button', { name: 'Develop all' }))
  expect(props.onDevelop).toHaveBeenCalled()
  rerender(<FilmBar {...props} open={2} />)
  expect(screen.getByRole('button', { name: 'Develop the other 2' })).toBeInTheDocument()
  rerender(<FilmBar {...props} open={0} />)
  expect(screen.queryByRole('button', { name: /^Develop/ })).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Leave film studio' }))
  expect(props.onClose).toHaveBeenCalled()
})
