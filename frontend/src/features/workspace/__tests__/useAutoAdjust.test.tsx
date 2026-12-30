import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useAutoAdjust } from '../useAutoAdjust'
import type { EditBatch } from '../edits/projectEdits'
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
    apply: vi.fn<(states: EditBatch) => void>(),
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
    expect(apply.mock.lastCall![0].first?.state.exposure.exposure).toBe(0.5)
    expect(pushStep).toHaveBeenCalledOnce()
    expect(notify.mock.lastCall![0].message).toBe('Corrected: exposure, white balance, horizon.')
    pushStep.mock.lastCall![0].undo()
    expect(apply.mock.lastCall![0].first?.state).toEqual(createDefaultQuickFixState())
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
    expect(apply.mock.lastCall![0].first?.state).toEqual(createDefaultQuickFixState())

    const own = createDefaultQuickFixState()
    own.crop.rect = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }
    const cropped = setup({ a: DARK }, { a: own })
    await cropped.run(['a'], 'auto_crop', true)
    expect(cropped.notify.mock.lastCall![0].message).toBe(
      'Straightened by 2°, in place of your crop.'
    )
    cropped.notify.mock.lastCall![0].step.undo()
    expect(cropped.apply.mock.lastCall![0].first?.state).toEqual(own)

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

  it('keeps a failed request available to retry even in quiet mode', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const failed = setup(new Error('offline'))
    await failed.run(['a'], 'auto_exposure', true)
    logged.mockRestore()
    const notice = failed.notify.mock.lastCall![0]
    expect(notice.message).toMatch(/could not be analysed. Please check/)
    expect(notice.failed).toBe(true)
    expect(notice.step).toBeUndefined()
    failed.suggest.mockResolvedValueOnce({ a: DARK })
    await act(async () => notice.retry())
    expect(failed.apply.mock.lastCall![0].first).toMatchObject({
      id: 'a',
      state: { exposure: { exposure: 0.5 }, crop: { rotation: 0 } },
    })
    expect(failed.pushStep).toHaveBeenCalledOnce()
  })

  it('retries an interrupted batch and the photos still waiting, without an empty undo', async () => {
    const ids = Array.from({ length: 49 }, (_, i) => String(i))
    const { run, suggest, notify, pushStep } = setup({})
    suggest.mockResolvedValueOnce(Object.fromEntries(ids.slice(0, 24).map((id) => [id, {}])))
    suggest.mockRejectedValueOnce(new Error('offline'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await run(ids, 'all')
    logged.mockRestore()
    const notice = notify.mock.lastCall![0]
    expect(notice.message).toMatch(/25 photos could not be analysed. Please check/)
    expect(notice.failed).toBe(true)
    expect(notice.step).toBeUndefined()
    expect(pushStep).not.toHaveBeenCalled()
    await act(async () => notice.retry())
    expect(suggest.mock.calls.slice(2)).toEqual([[ids.slice(24, 48)], [ids.slice(48)]])
  })

  it('offers undo for changes and retries only missing analyses, even across batches', async () => {
    const ids = Array.from({ length: 26 }, (_, i) => String(i))
    const { run, suggest, notify, pushStep, apply } = setup({})
    suggest.mockResolvedValueOnce(Object.fromEntries(ids.slice(0, 23).map((id) => [id, FINE])))
    suggest.mockResolvedValueOnce({ '24': DARK })
    await run(ids, 'auto_white_balance')
    const notice = notify.mock.lastCall![0]
    expect(notice.message).toMatch(/1 photo corrected.*2 .*could not be analysed/)
    expect(notice.failed).toBe(true)
    expect(notice.step).toBe(pushStep.mock.lastCall![0])
    notice.step.undo()
    expect(apply.mock.lastCall![0]).toEqual({
      recipes: { '24': {} },
      first: { id: '24', state: createDefaultQuickFixState() },
    })
    notice.step.redo()
    suggest.mockResolvedValueOnce({ '23': DARK })
    await act(async () => notice.retry())
    expect(suggest).toHaveBeenLastCalledWith(['23', '25'])
    expect(apply.mock.lastCall![0].first).toMatchObject({
      id: '23',
      state: { color: { temperature: -0.1 }, exposure: { exposure: 0 } },
    })
    await act(async () => notify.mock.lastCall![0].retry())
    expect(suggest).toHaveBeenLastCalledWith(['25'])
    expect(notify.mock.lastCall![0].failed).toBe(true)
  })

  it('reports photos as corrected only when they are saved', async () => {
    const { run, save, notify } = setup({ a: DARK, b: DARK })
    save.mockResolvedValue(false)
    await run(['a', 'b'], 'all')
    expect(save).toHaveBeenCalledWith(['a', 'b'])
    expect(notify.mock.lastCall![0].failed).toBe(true)
    expect(notify.mock.lastCall![0].retry).toBeUndefined()
    expect(notify.mock.lastCall![0].message).toBe(
      '2 photos corrected. They are not saved yet, Arciva tries again.'
    )
  })
})
