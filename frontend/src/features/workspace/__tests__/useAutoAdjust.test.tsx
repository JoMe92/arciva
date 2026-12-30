import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useAutoAdjust } from '../useAutoAdjust'
import { withSuggestion } from '../autoActions'
import { createDefaultQuickFixState, type QuickFixState } from '../quickFixState'

const RECT = { x: 0.02, y: 0.02, width: 0.96, height: 0.96 }
const DARK = {
  exposure: { exposure: 0.5, contrast: 1.1, highlights: 0, shadows: 0.1 },
  color: { temperature: -0.1, tint: 0 },
  crop: { rotation: 2, rect: RECT },
}
const FINE = {
  exposure: { exposure: 0, contrast: 1, highlights: 0, shadows: 0 },
  color: { temperature: 0, tint: 0 },
}

function setup(answer: Record<string, object> | Error, states: Record<string, QuickFixState> = {}) {
  const props = {
    suggest: vi.fn(async (ids: string[]) => {
      if (answer instanceof Error) throw answer
      return Object.fromEntries(Object.entries(answer).filter(([id]) => ids.includes(id)))
    }),
    statesRef: { current: new Map(Object.entries(states)) },
    apply: vi.fn(),
    save: vi.fn(async () => true),
    inOrder: (task: () => void | Promise<void>) => void task(),
    notify: vi.fn(),
    pushStep: vi.fn(),
  }
  const { result } = renderHook(() => useAutoAdjust(props))
  const run = (...args: Parameters<typeof result.current>) =>
    act(async () => result.current(...args))
  return { ...props, run }
}

describe('withSuggestion', () => {
  it('changes only what was asked for and keeps the other edits', () => {
    const own = createDefaultQuickFixState()
    own.color.saturation = 0.4
    own.grain.amount = 0.2
    const next = withSuggestion(own, DARK, 'auto_white_balance')
    expect(next.color).toEqual({ temperature: -0.1, tint: 0, saturation: 0.4, vibrance: 0 })
    expect(next.exposure).toEqual(own.exposure)
    expect(next.crop).toEqual(own.crop)
    expect(next.grain.amount).toBe(0.2)
  })

  it('keeps a crop that somebody chose', () => {
    const own = createDefaultQuickFixState()
    expect(withSuggestion(own, DARK, 'all').crop.rotation).toBe(2)
    own.crop.rect = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }
    expect(withSuggestion(own, DARK, 'all').crop).toEqual(own.crop)
    // Whoever asks for the crop itself wants a new one, as for a scan of film.
    expect(withSuggestion(own, DARK, 'auto_crop').crop).toMatchObject(DARK.crop)
  })
})

describe('useAutoAdjust', () => {
  it('corrects a photo in one step that can be undone', async () => {
    const { run, apply, pushStep, notify } = setup({ a: DARK })
    await run(['a'], 'all')
    expect(apply.mock.lastCall![0].first.state.exposure.exposure).toBe(0.5)
    expect(pushStep).toHaveBeenCalledOnce()
    expect(notify.mock.lastCall![0].message).toBe('Corrected: exposure, white balance, horizon.')
    pushStep.mock.lastCall![0].undo()
    expect(apply.mock.lastCall![0].first.state).toEqual(createDefaultQuickFixState())
  })

  it('says so when there is nothing to correct', async () => {
    const { run, apply, pushStep, notify } = setup({ a: FINE })
    await run(['a'], 'auto_exposure', true)
    expect(apply).not.toHaveBeenCalled()
    expect(pushStep).not.toHaveBeenCalled()
    expect(notify.mock.lastCall![0].message).toBe('There is nothing to correct in this photo.')
  })

  it('says what it looked for when a photo is not straightened', async () => {
    const straight = setup({ a: FINE })
    await straight.run(['a'], 'auto_crop', true)
    expect(straight.notify.mock.lastCall![0].message).toMatch(/^Arciva found no clear lines/)
    const own = createDefaultQuickFixState()
    own.crop.rect = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }
    const cropped = setup({ a: FINE }, { a: own })
    await cropped.run(['a'], 'auto_crop', true)
    expect(cropped.apply).not.toHaveBeenCalled()
  })

  it('does not tilt a photo again whose lines were made straight', async () => {
    const own = createDefaultQuickFixState()
    own.geometry.corners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]
    const { run, apply, notify } = setup({ a: DARK }, { a: own })
    await run(['a'], 'auto_crop', true)
    expect(apply).not.toHaveBeenCalled()
    expect(notify.mock.lastCall![0].message).toMatch(/was set with lines/)
  })

  it('says by how much it straightened a photo, with a way back', async () => {
    const { run, notify, apply } = setup({ a: DARK })
    await run(['a'], 'auto_crop', true)
    const { message, step } = notify.mock.lastCall![0]
    expect(message).toBe('Straightened by 2°.')
    step.undo()
    expect(apply.mock.lastCall![0].first.state).toEqual(createDefaultQuickFixState())

    const own = createDefaultQuickFixState()
    own.crop.rect = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }
    const cropped = setup({ a: DARK }, { a: own })
    await cropped.run(['a'], 'auto_crop', true)
    expect(cropped.notify.mock.lastCall![0].message).toBe(
      'Straightened by 2°, in place of your crop.'
    )
    cropped.notify.mock.lastCall![0].step.undo()
    expect(cropped.apply.mock.lastCall![0].first.state).toEqual(own)

    const again = setup({ a: DARK }, { a: withSuggestion(own, DARK, 'auto_crop') })
    await again.run(['a'], 'auto_crop', true)
    expect(again.apply).not.toHaveBeenCalled()
    expect(again.notify.mock.lastCall![0].message).toBe('The crop fits already.')
  })

  it('names the lines when the walls of a building run together', async () => {
    const lean = { ...FINE, converging: true }
    const { run, notify } = setup({ a: lean, b: { ...lean, crop: DARK.crop } })
    await run(['a'], 'auto_crop')
    expect(notify.mock.lastCall![0].message).toBe(
      'The photo is not tilted, but its walls run together. “Geometry” makes them upright with lines.'
    )
    await run(['b'], 'auto_crop')
    expect(notify.mock.lastCall![0].message).toBe(
      'Straightened by 2°. Its walls run together. “Geometry” makes them upright with lines.'
    )
    await run(['b'], 'all')
    expect(notify.mock.lastCall![0].message).not.toMatch(/Geometry/)
  })

  it('counts the photos of a selection and asks for them in parts', async () => {
    const ids = Array.from({ length: 30 }, (_, index) => `p${index}`)
    const answer = Object.fromEntries(ids.map((id, index) => [id, index ? DARK : FINE]))
    const { run, suggest, notify } = setup(answer)
    await run(ids, 'all')
    expect(suggest).toHaveBeenCalledTimes(2)
    expect(notify.mock.lastCall![0].message).toBe('29 photos corrected. 1 did not need it.')
  })

  it('reports photos that could not be analysed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const failed = setup(new Error('offline'))
    await failed.run(['a'], 'all')
    expect(failed.notify.mock.lastCall![0].message).toMatch(/could not be analysed. Please check/)
    const partly = setup({ a: DARK })
    await partly.run(['a', 'b'], 'all')
    expect(partly.apply).toHaveBeenCalledOnce()
    expect(partly.notify.mock.lastCall![0].message).toBe(
      '1 photo corrected. 1 could not be analysed.'
    )
  })

  it('reports photos as corrected only when they are saved', async () => {
    const { run, save, notify } = setup({ a: DARK, b: DARK })
    save.mockResolvedValue(false)
    await run(['a', 'b'], 'all')
    expect(save).toHaveBeenCalledWith(['a', 'b'])
    expect(notify.mock.lastCall![0].message).toBe(
      '2 photos corrected. They are not saved yet, Arciva tries again.'
    )
  })
})
