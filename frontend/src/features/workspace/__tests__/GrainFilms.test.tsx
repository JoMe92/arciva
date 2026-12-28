import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProfilePhoto } from '../components/ProfileTool'
import { QuickFixPanel } from '../components/QuickFixPanel'
import type { QuickFixGrainState } from '../edits/detail'
import { GRAIN_FILMS } from '../grain/films'
import { tellPhotoZoom } from '../photoZoom'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'

const drawn = vi.hoisted(() => ({
  grains: [] as Record<string, unknown>[],
  part: null as { image: { data: number[] } } | null,
}))
vi.mock('../grain/support', () => ({ useKnowsFilms: () => true }))
vi.mock('../grain/useGrainSamples', () => ({
  useGrainPart: () => drawn.part,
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
/** Each test has a photo of its own, because the tool remembers what it took away from one. */
let photos = 0

function open(grain?: QuickFixGrainState, look?: typeof LOOK, compact = false) {
  state = {
    ...createDefaultQuickFixState(),
    ...(grain && { grain }),
    ...(look && { look }),
  } as QuickFixState
  const photo = { id: `photo-${++photos}`, type: 'JPEG' } as ProfilePhoto
  const panel = () => (
    <QuickFixPanel
      photo={photo}
      compact={compact}
      hasSelection
      selectionCount={1}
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
    drawn.part = null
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
    expect(grain).toEqual({ amount: 0.5, size: 'medium', profile: 'neg-portrait-400' })
    expect(seed).toEqual(expect.any(Number))
    update()
    expect(pressed()).toEqual(['Portrait 400'])

    // Nobody has changed the amount, so each film has the one that suits it.
    expect(drawn.grains.at(-1)!['neg-everyday-200']).toMatchObject({ amount: 0.55 })
    expect(drawn.grains.at(-1)!['neg-portrait-160']).toMatchObject({ amount: 0.5 })
    expect(drawn.grains.at(-1)!['neg-lowlight-800']).toMatchObject({ amount: 0.5 })

    // After that, the next film keeps strength, size and pattern, and has colors of its own.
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
    expect(pressed()).toEqual(['Super 8'])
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

  const amount = () => screen.queryByRole('slider', { name: 'Amount' }) as HTMLInputElement | null
  const slideTo = (value: number) => {
    fireEvent.pointerDown(amount()!)
    fireEvent.change(amount()!, { target: { value: String(value) } })
    fireEvent.pointerUp(amount()!)
  }

  it('changes the strength of the grain of a look, and keeps its film (EDIT-17)', () => {
    const update = open(undefined, { ...LOOK, strength: 0.5 })
    expect(amount()!.value).toBe('20')
    slideTo(60)
    expect(state.grain).toEqual({ amount: 0.6, size: 'medium', profile: 'cine-super8', seed: 5 })
    update()
    expect(pressed()).toEqual(['Super 8'])
    // Also at 0, where it must not become the grain of the look again.
    slideTo(0)
    update()
    expect(pressed()).toEqual(['Super 8'])
    expect(amount()!.value).toBe('0')
    press('Use the grain of the look')
    update()
    expect(amount()!.value).toBe('20')
  })

  it('does not take the strength of a look for a wish of the user', () => {
    const update = open(undefined, { ...LOOK, strength: 0.5 })
    expect(drawn.grains.at(-1)!['cine-super8']).toMatchObject({ amount: 0.2 })
    press('Super 16')
    expect(state.grain).toMatchObject({ profile: 'cine-super16', amount: 0.4 })
    update()
    slideTo(70)
    update()
    press('Daylight 50')
    expect(state.grain).toMatchObject({ profile: 'cine-50d', amount: 0.7 })
  })

  it('explains a film below the tiles once it is chosen', () => {
    const update = open()
    press('Cinema')
    const seen = () => screen.getByText(/warm light of lamps/).getAttribute('aria-hidden')
    expect(seen()).toBe('true')
    press('Tungsten 500')
    update()
    expect(seen()).toBeNull()
  })

  it('has no strength to set without grain', () => {
    const update = open()
    press('Black & White')
    expect(amount()).toBeNull()
    expect(screen.getByText('Choose a grain, then set its strength here.')).toBeTruthy()
    press('Fine 50')
    update()
    expect(amount()!.value).toBe('50')
    // The slider of the simple grain stays while it is moved to 0.
    state = { ...state, grain: { amount: 0.3, size: 'coarse' } }
    update()
    slideTo(0)
    update()
    expect(state.grain).toEqual({ amount: 0, size: 'coarse' })
    expect(amount()).toBeTruthy()
    expect(pressed()).toEqual(['Coarse'])
    press('None')
    update()
    expect(amount()).toBeNull()
  })

  it('brings back a film with all its values after "None"', () => {
    const film = {
      amount: 0.6,
      size: 'medium',
      profile: 'slide-50',
      scale: 1.4,
      color: 0.7,
      seed: 8,
    } as const
    const update = open(film)
    press('None')
    update()
    expect(state.grain).toEqual({ amount: 0, size: 'medium' })
    press('Slide 50')
    expect(state.grain).toEqual(film)
  })

  it('gives a black and white photo gray grain, and says what the films do to colors', () => {
    const update = open({ amount: 0.3, size: 'medium', profile: 'neg-portrait-400', seed: 1 })
    press('Black & White')
    expect(screen.getByText('Only the grain. The colors stay.')).toBeTruthy()
    state = { ...state, color: { ...state.color, saturation: -1 } }
    update()
    expect(screen.queryByText('Only the grain. The colors stay.')).toBeNull()
    press('Color negative')
    expect(drawn.grains.at(-1)!['neg-portrait-400']).toMatchObject({ color: 0 })
    const share = screen.getByRole('slider', { name: 'Color share', hidden: true })
    expect(share).toHaveProperty('disabled', true)
    expect(share).toHaveProperty('value', '0')
    expect(state.grain.color).toBeUndefined()
  })

  it('does not say that a smaller picture shows less of the simple grain', () => {
    open({ amount: 0.3, size: 'fine' })
    expect(screen.getByText('Judge grain at 100%.')).toBeTruthy()
    expect(screen.queryByText(/smaller picture/)).toBeNull()
  })

  it('opens the kind of film that suits the photo', () => {
    const kind = () =>
      within(screen.getByRole('group', { name: 'Kinds of film' }))
        .getAllByRole('button', { pressed: true })
        .map((button) => button.textContent)
    const update = open()
    press('Color negative')
    press('Portrait 400')
    update()
    cleanup()
    open()
    expect(kind()).toEqual(['Color negative'])
    cleanup()

    // An original that is gray itself.
    drawn.part = { image: { data: [90, 90, 90, 255] } }
    const updateGray = open()
    expect(kind()).toEqual(['Black & White'])
    // What was chosen for it stays in sight, also after "None".
    press('Cinema')
    press('Super 8')
    updateGray()
    press('None')
    updateGray()
    expect(kind()).toEqual(['Cinema'])
    cleanup()

    // Edits without colors, and a color photo again.
    drawn.part = null
    open(undefined, { ...LOOK, adjustments: { blackWhite: { enabled: true } } } as never)
    expect(kind()).toEqual(['Black & White'])
    cleanup()
    open()
    expect(kind()).toEqual(['Cinema'])
  })

  it('leads to 100 %, and back', () => {
    const show = vi.fn()
    open()
    expect(screen.queryByRole('button', { name: 'Show at 100%' })).toBeNull()
    act(() => tellPhotoZoom({ showsPixels: false, loading: false, show }))
    press('Show at 100%')
    act(() => tellPhotoZoom({ showsPixels: true, loading: true, show }))
    expect(screen.getByText('Loading all pixels of the photo…')).toBeTruthy()
    act(() => tellPhotoZoom({ showsPixels: true, loading: false, show }))
    const about = (text: string) => screen.getByText(text).getAttribute('aria-hidden')
    expect(about('This photo has no grain.')).toBeNull()
    expect(about('An export in full size has this grain.')).toBe('true')
    press('Fit the photo')
    expect(show.mock.calls).toEqual([[true], [false]])
    act(() => tellPhotoZoom(null))
  })

  it('has a name for each film', () => {
    expect(new Set(GRAIN_FILMS.map(({ name }) => name)).size).toBe(17)
  })
})
