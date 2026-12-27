import { fireEvent, render, screen, within } from '@testing-library/react'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickFixPanel } from '../components/QuickFixPanel'
import type { QuickFixGrainState } from '../edits/detail'
import { GRAIN_FILMS } from '../grain/films'
import { tellPhotoZoom } from '../photoZoom'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'

const drawn = vi.hoisted(() => ({ grains: [] as Record<string, unknown>[] }))
vi.mock('../grain/support', () => ({ useKnowsFilms: () => true }))
vi.mock('../grain/useGrainSamples', () => ({
  useGrainPart: () => null,
  useGrainSamples: (_part: unknown, grains: Record<string, unknown>) => {
    drawn.grains.push(grains)
    return {}
  },
}))

const LOOK = {
  id: 'l1',
  name: 'Evening',
  strength: 1,
  adjustments: { grain: { amount: 0.4, size: 'medium', profile: 'cine-super8', seed: 5 } },
}
let state: QuickFixState

function open(grain?: QuickFixGrainState, look?: typeof LOOK, compact = false) {
  state = {
    ...createDefaultQuickFixState(),
    ...(grain && { grain }),
    ...(look && { look }),
  } as QuickFixState
  const panel = () => (
    <QuickFixPanel
      compact={compact}
      hasSelection
      selectionCount={1}
      onStartCrop={vi.fn()}
      cropping={false}
      quickFixState={state}
      onQuickFixChange={(updater) => {
        state = updater(state)
      }}
      onQuickFixGroupReset={vi.fn()}
      onQuickFixGlobalReset={vi.fn()}
      previewBusy={false}
    />
  )
  const { rerender } = render(panel())
  fireEvent.click(screen.getByRole('tab', { name: /^Detail/ }))
  const title = screen.getAllByRole('button', { name: /^Grain/ })[0]
  if (title.getAttribute('aria-expanded') !== 'true') fireEvent.click(title)
  return () => rerender(panel())
}
const films = () => screen.getByRole('group', { name: 'Grain' })
const names = () =>
  within(films())
    .getAllByRole('button')
    .map((button) => button.textContent)
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const pressed = () =>
  within(films())
    .getAllByRole('button', { pressed: true })
    .map((button) => button.textContent)

describe('the library of grain', () => {
  beforeEach(() => {
    window.localStorage.clear()
    drawn.grains = []
  })

  it.each([true, false])('chooses a film with its name (phone: %s)', (compact) => {
    const update = open(undefined, undefined, compact)
    press('Black & White')
    expect(names()).toContain('Classic 400')
    press('Color negative')
    expect(names()).toEqual([
      'None',
      'Portrait 160',
      'Portrait 400',
      'Everyday 200',
      'Low light 800',
    ])
    expect(pressed()).toEqual(['None'])
    press('Portrait 400')
    const { seed, ...grain } = state.grain
    expect(grain).toEqual({ amount: 0.35, size: 'medium', profile: 'neg-portrait-400' })
    expect(seed).toEqual(expect.any(Number))
    update()
    expect(pressed()).toEqual(['Portrait 400'])

    // The next film keeps strength, size and pattern, and has colors of its own.
    state = { ...state, grain: { ...state.grain, amount: 0.2, scale: 1.5, color: 0.9 } }
    update()
    press('Low light 800')
    expect(state.grain).toEqual({
      amount: 0.2,
      size: 'medium',
      profile: 'neg-lowlight-800',
      scale: 1.5,
      seed,
    })
    update()
    press('None')
    expect(state.grain).toEqual({ amount: 0, size: 'medium' })
  })

  it('shows samples of exactly what a tap gives', () => {
    open({ amount: 0.3, size: 'medium', profile: 'slide-50', roughness: 0.1, seed: 4 })
    expect(drawn.grains.at(-1)).toEqual({
      'slide-50': { amount: 0.3, size: 'medium', profile: 'slide-50', roughness: 0.1, seed: 4 },
      'slide-100': { amount: 0.3, size: 'medium', profile: 'slide-100', roughness: 0.1, seed: 4 },
    })
  })

  it('opens the simple grain of an older photo, and keeps it without a film', () => {
    open({ amount: 0.3, size: 'coarse' })
    expect(names()).toEqual(['None', 'Fine', 'Medium', 'Coarse'])
    expect(pressed()).toEqual(['Coarse'])
    expect(screen.queryByText('More')).toBeNull()
    press('Fine')
    expect(state.grain).toEqual({ amount: 0.3, size: 'fine' })
  })

  it('offers no film format for formats of their own', () => {
    const update = open({ amount: 0.3, size: 'medium', profile: 'cine-500t', seed: 4 })
    expect(screen.getByRole('radiogroup', { name: 'Film format' })).toBeTruthy()
    state = { ...state, grain: { ...state.grain, profile: 'cine-super8' } }
    update()
    expect(screen.queryByRole('radiogroup', { name: 'Film format' })).toBeNull()
  })

  it('says when the grain comes from the look, and lets the user replace it', () => {
    const update = open(undefined, LOOK)
    expect(screen.getByText(/look “Evening” brings this grain: Super 8/)).toBeTruthy()
    // Nothing is chosen for the photo itself.
    expect(within(films()).queryAllByRole('button', { pressed: true })).toEqual([])
    press('None')
    expect(state.grain).toEqual({ amount: 0, size: 'medium', seed: 5 })
    update()
    expect(pressed()).toEqual(['None'])
    press('Use the grain of the look')
    expect(state.grain).toEqual({ amount: 0, size: 'medium' })
    update()
    // The pattern stays in its place.
    press('Super 16')
    expect(state.grain).toMatchObject({ profile: 'cine-super16', seed: 5 })
  })

  it('leads to 100 %, and back', () => {
    const show = vi.fn()
    open()
    expect(screen.queryByRole('button', { name: 'Show at 100%' })).toBeNull()
    act(() => tellPhotoZoom({ showsPixels: false, loading: false, show }))
    press('Show at 100%')
    act(() => tellPhotoZoom({ showsPixels: true, loading: true, show }))
    expect(screen.getByText('Loading all pixels of the photo…')).toBeTruthy()
    press('Fit the photo')
    expect(show.mock.calls).toEqual([[true], [false]])
    act(() => tellPhotoZoom(null))
  })

  it('has a name for each film', () => {
    expect(new Set(GRAIN_FILMS.map(({ name }) => name)).size).toBe(17)
  })
})
