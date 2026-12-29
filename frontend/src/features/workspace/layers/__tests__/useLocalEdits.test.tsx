import { act, renderHook, waitFor } from '@testing-library/react'
import { useMemo, useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultQuickFixState, type QuickFixState } from '../../quickFixState'
import type { ImageMask, LinearMask, Patch, Stroke } from '../types'
import { useLocalEdits } from '../useLocalEdits'

const mocks = vi.hoisted(() => ({
  findObject: vi.fn(),
  removeFromPhoto: vi.fn(),
  exactMask: vi.fn(),
  storeEditImage: vi.fn(),
  renderColor: vi.fn(),
  findDust: vi.fn(),
  prepareFinding: vi.fn(),
  prepareFilling: vi.fn(),
  encodePng: vi.fn(),
  storedMask: vi.fn(),
  renderLayerMask: vi.fn(),
}))
vi.mock('../../../../shared/api/editTools', async (original) => ({
  ...(await original<object>()),
  findDust: mocks.findDust,
}))
vi.mock('../../models/objectModels', () => ({
  findObject: mocks.findObject,
  prepareFinding: mocks.prepareFinding,
  prepareFilling: mocks.prepareFilling,
}))
vi.mock('../../models/removal', () => ({ removeFromPhoto: mocks.removeFromPhoto }))
vi.mock('../../models/objectMask', async (original) => ({
  ...(await original<object>()),
  exactMask: mocks.exactMask,
}))
vi.mock('../../../../shared/api/editImages', () => ({ storeEditImage: mocks.storeEditImage }))
vi.mock('../../../../shared/png', () => ({ encodePng: mocks.encodePng }))
vi.mock('../objectPlaces', async (original) => ({
  ...(await original<object>()),
  storedMask: mocks.storedMask,
}))
vi.mock('../../worker/client', () => ({
  findHealSource: vi.fn(),
  renderColor: mocks.renderColor,
  renderLayerMask: mocks.renderLayerMask,
}))
vi.mock('../photoPixels', () => ({
  colorAt: vi.fn(),
  photoPixels: async () => ({ width: 4, height: 4 }),
}))

const source = { url: '/photo', assetId: 'a' }
const mask = (count: number) => new Uint8Array(16).map((_, at) => (at < count ? 255 : 0))
const last = (count: number) => mask(count).reverse()
const without = (all: Uint8Array, gone: Uint8Array) =>
  all.map((value, at) => Math.min(value, 255 - gone[at]))
const found = { scores: [0.5, 0.9, 0.7], masks: [mask(2), mask(5), mask(9)] }

const open = () =>
  renderHook(() => {
    const [state, setState] = useState<QuickFixState>(createDefaultQuickFixState)
    const local = useLocalEdits({ source, state, onChange: setState, onLive: () => undefined })
    return { state, local, slide: setState }
  }).result

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  let count = 0
  mocks.findObject.mockReset().mockResolvedValue(found)
  mocks.exactMask.mockReset().mockImplementation(async (answer) => answer)
  mocks.storeEditImage.mockReset().mockImplementation(async () => `image-${++count}`)
  mocks.encodePng.mockReset().mockResolvedValue(new Blob())
  mocks.storedMask.mockReset()
  mocks.removeFromPhoto.mockReset()
  mocks.prepareFinding.mockReset().mockResolvedValue(undefined)
  mocks.prepareFilling.mockReset().mockResolvedValue(undefined)
})

describe('an area that is drawn while another photo comes', () => {
  it('is saved for its own photo only', () => {
    let saved: Record<string, QuickFixState> = {}
    const onLive = vi.fn()
    const { result, rerender } = renderHook(
      ({ assetId }) => {
        const [states, setStates] = useState<Record<string, QuickFixState>>(() => ({
          a: createDefaultQuickFixState(),
          b: createDefaultQuickFixState(),
        }))
        saved = states
        const of = useMemo(() => ({ url: '/photo', assetId }), [assetId])
        return useLocalEdits({
          source: of,
          state: states[assetId],
          onChange: (update) =>
            setStates((prev) => ({ ...prev, [assetId]: update(prev[assetId]) })),
          onLive,
        })
      },
      { initialProps: { assetId: 'a' } }
    )
    act(() => result.current.addLayer('linear'))
    const part: LinearMask = { ...(result.current.part as LinearMask), to: [0.1, 0.2] }
    act(() => result.current.changePart(0, part, false))
    expect(saved.a.layers[0].mask[0]).not.toEqual(part)
    rerender({ assetId: 'b' })
    expect(onLive).toHaveBeenLastCalledWith(null)
    expect(saved.a.layers[0].mask[0]).toEqual(part)
    expect(saved.b.layers).toEqual([])
  })
})

describe('point colors', () => {
  const pick = async (hook: ReturnType<typeof open>, index: number | null = null) => {
    act(() => hook.current.local.selectTool({ type: 'point', index }))
    act(() => hook.current.local.pickPointColor([0.5, 0.5]))
    await waitFor(() => expect(hook.current.local.working).toBe(false))
  }

  it('are taken from the photo as it is after the earlier edits', async () => {
    mocks.renderColor.mockReset().mockResolvedValue([1, 0.5, 0.5])
    const hook = open()
    await pick(hook)
    expect(hook.current.local.tool).toBeNull()
    expect(hook.current.state.pointColors).toMatchObject([
      { hue: 0, saturation: 1, luminance: 0.75, hueShift: 0 },
    ])
    mocks.renderColor.mockResolvedValue([0, 0, 1])
    await pick(hook)
    expect(hook.current.state.pointColors.map(({ hue }) => hue)).toEqual([0, 240])
  })

  it('belong to the chosen layer', async () => {
    mocks.renderColor.mockReset().mockResolvedValue([0, 1, 0])
    const hook = open()
    act(() => hook.current.local.addLayer('whole'))
    await pick(hook)
    expect(hook.current.state.pointColors).toEqual([])
    expect(hook.current.state.layers[0].look.pointColors).toMatchObject([{ hue: 120 }])
  })
})

describe('portrait layers', () => {
  const parts = [
    { kind: 'eyes' as const, png: btoa('eyes') },
    { kind: 'hair' as const, png: btoa('hair') },
  ]

  it('creates one history step after all the masks have arrived, including on retry', async () => {
    const change = vi.fn()
    const state = createDefaultQuickFixState()
    const { result } = renderHook(() =>
      useLocalEdits({ source, state, onChange: change, onLive: vi.fn() })
    )
    mocks.storeEditImage.mockResolvedValueOnce('first').mockRejectedValueOnce(new Error('offline'))
    act(() => result.current.addPortrait(parts, 2))
    await waitFor(() => expect(result.current.failure?.again).toBeTypeOf('function'))
    expect(change).not.toHaveBeenCalled()
    act(() => result.current.failure?.again?.())
    await waitFor(() => expect(change).toHaveBeenCalledTimes(1))
    const edited: QuickFixState = change.mock.calls[0][0](state)
    expect(edited.layers.map(({ name }) => name)).toEqual(['Person 2 · Eyes', 'Person 2 · Hair'])
    expect(state.layers).toEqual([])
  })

  it('numbers repeated areas without changing the person', async () => {
    const hook = open()
    for (let at = 0; at < 2; at++) {
      act(() => hook.current.local.addPortrait([parts[0]], 1))
      await waitFor(() => expect(hook.current.state.layers).toHaveLength(at + 1))
    }
    expect(hook.current.local.layer?.name).toBe('Person 1 · Eyes 2')
  })

  it('stops uploads when leaving the photo and never applies a late result', async () => {
    const change = vi.fn()
    const state = createDefaultQuickFixState()
    const { result, rerender } = renderHook(
      (photo) => useLocalEdits({ source: photo, state, onChange: change, onLive: vi.fn() }),
      { initialProps: source }
    )
    let finish!: (name: string) => void
    mocks.storeEditImage.mockReturnValueOnce(
      new Promise<string>((done) => {
        finish = done
      })
    )
    act(() => result.current.addPortrait(parts, null))
    await waitFor(() => expect(mocks.storeEditImage).toHaveBeenCalledOnce())
    rerender({ assetId: 'b', url: '/other' })
    expect(mocks.storeEditImage.mock.calls[0][2].aborted).toBe(true)
    await act(async () => finish('late'))
    expect(mocks.storeEditImage).toHaveBeenCalledOnce()
    expect(change).not.toHaveBeenCalled()
    expect(result.current.layer).toBeNull()
  })

  it('does not upload a partial selection when there is too little space', () => {
    const hook = open()
    for (let at = 0; at < 15; at++) act(() => hook.current.local.addLayer('whole'))
    act(() => hook.current.local.addPortrait(parts, null))
    expect(hook.current.local.working).toBe(false)
    expect(mocks.storeEditImage).not.toHaveBeenCalled()
    expect(hook.current.state.layers).toHaveLength(15)
  })
})

describe('objects', () => {
  it('make a layer once one is found, and can be corrected', async () => {
    const hook = open()
    act(() => hook.current.local.addLayer('object'))
    expect(hook.current.state.layers).toEqual([])
    act(() => hook.current.local.pickObject([0.5, 0.5]))
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    expect(hook.current.state.layers).toHaveLength(1)
    expect(hook.current.local.layer?.mask).toMatchObject([{ type: 'image', image: 'image-1' }])
    expect(mocks.exactMask.mock.lastCall?.[0]).toBe(found.masks[1])

    // On the object: something is taken away. Of the answers, the best would leave nothing.
    act(() => hook.current.local.pickObject([0.1, 0.1]))
    await waitFor(() => expect(hook.current.local.points).toHaveLength(2))
    expect(mocks.findObject.mock.lastCall?.[1]).toEqual([{ x: 0.1, y: 0.1, keep: true }])
    expect(hook.current.local.points.map(({ keep }) => keep)).toEqual([true, false])
    expect(mocks.encodePng.mock.lastCall?.[0]).toEqual(without(mask(5), mask(2)))
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    expect(hook.current.local.reach).toBe('part')

    // Beside it: the new place comes to the object, and nothing is lost.
    mocks.findObject.mockResolvedValue({ ...found, masks: [last(1), last(4), last(6)] })
    act(() => hook.current.local.pickObject([0.9, 0.9]))
    await waitFor(() => expect(hook.current.local.points).toHaveLength(3))
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    expect(hook.current.local.points[2].keep).toBe(true)
    const both = without(mask(5), mask(2)).map((value, at) => Math.max(value, last(4)[at]))
    expect(mocks.encodePng.mock.lastCall?.[0]).toEqual(both)

    act(() => hook.current.local.setReach('whole'))
    await waitFor(() => expect(hook.current.local.reach).toBe('whole'))
    expect(hook.current.state.layers).toHaveLength(1)
    expect(hook.current.local.layer?.mask).toMatchObject([{ image: 'image-4' }])
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    // Again: back to what the model likes most.
    act(() => hook.current.local.setReach('whole'))
    await waitFor(() => expect(hook.current.local.reach).toBe('between'))
  })

  it('make a layer for all around them', async () => {
    const hook = open()
    act(() => hook.current.local.addLayer('background'))
    act(() => hook.current.local.pickObject([0.5, 0.5]))
    await waitFor(() => expect(hook.current.state.layers).toHaveLength(1))
    expect(hook.current.state.layers[0]).toMatchObject({
      name: 'Background',
      mask: [{ type: 'image', image: 'image-1', invert: true }],
    })
  })

  it('go on with one that was stored before, turned as the photo is now', async () => {
    mocks.storedMask.mockResolvedValue(mask(5))
    const hook = open()
    act(() => hook.current.local.addLayer('whole'))
    const part: ImageMask = { type: 'image', image: 'old', quarters: 1, feather: 0.2 }
    act(() =>
      hook.current.local.changeLayer(hook.current.local.layer!.id, (layer) => ({
        ...layer,
        mask: [part],
      }))
    )
    act(() => hook.current.local.selectTool({ type: 'mask', part: 0 }))
    act(() => hook.current.local.pickObject([0.9, 0.9]))
    await waitFor(() =>
      expect(hook.current.local.layer?.mask).toEqual([{ ...part, image: 'image-1', quarters: 0 }])
    )
    expect(mocks.storedMask.mock.lastCall?.slice(0, 2)).toEqual(['a', part])
  })

  it('are taken away where the layer covers the place, and added where it does not', async () => {
    const hook = open()
    act(() => hook.current.local.addLayer('linear'))
    act(() => hook.current.local.startMask('image', true))
    // A tree in front of the sky, which a gradient covers.
    mocks.renderLayerMask.mockResolvedValue({ width: 4, height: 4, data: mask(16) })
    act(() => hook.current.local.pickObject([0.1, 0.1]))
    await waitFor(() => expect(hook.current.local.layer?.mask).toHaveLength(2))
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    expect(hook.current.local.part).toMatchObject({ type: 'image', op: 'subtract' })

    // One that the gradient does not reach.
    mocks.renderLayerMask.mockResolvedValue({ width: 4, height: 4, data: mask(0) })
    act(() => hook.current.local.pickObject([0.9, 0.9]))
    await waitFor(() => expect(hook.current.local.layer?.mask).toHaveLength(3))
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    expect(hook.current.local.part).toMatchObject({ type: 'image', op: 'add' })
    expect(hook.current.local.layer?.mask[1]).toMatchObject({ op: 'subtract' })
  })

  it('make no layer if there is nothing', async () => {
    mocks.findObject.mockResolvedValue({ ...found, masks: [mask(0), mask(0), mask(0)] })
    const hook = open()
    act(() => hook.current.local.addLayer('object'))
    act(() => hook.current.local.pickObject([0.5, 0.5]))
    await waitFor(() => expect(hook.current.local.failure?.message).toMatch(/Nothing was found/))
    expect(hook.current.state.layers).toEqual([])
  })
})

describe('remove', () => {
  const stroke: Stroke = { points: [0, 0], radius: 0.1, hardness: 1, opacity: 1, erase: false }
  const patch: Patch = { type: 'patch', image: 'p', rect: [0, 0, 1, 1], quarters: 0, opacity: 1 }

  it('sees what was removed before', async () => {
    mocks.removeFromPhoto.mockResolvedValue(patch)
    const hook = open()
    act(() => {
      hook.current.local.remove(stroke)
      hook.current.local.remove(stroke)
    })
    await waitFor(() => expect(hook.current.state.retouch).toEqual([patch, patch]))
    expect(mocks.removeFromPhoto.mock.calls.map(([, state]) => state.retouch.length)).toEqual([
      0, 1,
    ])
    expect(mocks.removeFromPhoto.mock.lastCall?.[3]).toBe(1)
  })

  it('says what the server lacks', async () => {
    const reason = Object.assign(new Error('The model could not be loaded.'), { status: 503 })
    mocks.removeFromPhoto.mockRejectedValue(reason)
    const hook = open()
    act(() => hook.current.local.remove(stroke))
    await waitFor(() => expect(hook.current.local.failure?.message).toBe(reason.message))
    expect(hook.current.state.retouch).toEqual([])
  })
})

describe('waiting', () => {
  const stroke: Stroke = {
    points: [0.4, 0.4],
    radius: 0.1,
    hardness: 1,
    opacity: 1,
    erase: false,
  }
  const patch: Patch = { type: 'patch', image: 'p', rect: [0, 0, 1, 1], quarters: 0, opacity: 1 }
  /** Work that ends when the test says so. */
  const held = () => {
    const answers: ((patch: Patch) => void)[] = []
    mocks.removeFromPhoto.mockImplementation(() => new Promise((done) => answers.push(done)))
    return answers
  }
  const signalOf = (call: number) => mocks.removeFromPhoto.mock.calls[call][5] as AbortSignal

  it('shows the place until the result is there', async () => {
    const answers = held()
    const hook = open()
    act(() => hook.current.local.remove(stroke))
    expect(hook.current.local.works).toMatchObject([
      { title: 'Removing the object…', place: { stroke } },
    ])
    await waitFor(() => expect(answers).toHaveLength(1))
    expect(hook.current.local.works[0].since).not.toBeNull()
    act(() => mocks.removeFromPhoto.mock.calls[0][4](0.42))
    expect(hook.current.local.works[0].loaded).toBe(0.42)
    act(() => answers[0](patch))
    await waitFor(() => expect(hook.current.local.works).toEqual([]))
    expect(hook.current.state.retouch).toEqual([patch])
    expect(hook.current.local.outcome).toBe('done')
  })

  it('ends at once when it is cancelled, and a late result is not used', async () => {
    const answers = held()
    const hook = open()
    act(() => hook.current.local.selectTool({ type: 'remove' }))
    act(() => hook.current.local.remove(stroke))
    await waitFor(() => expect(answers).toHaveLength(1))
    // What Escape and "back" call. The tool stays open.
    act(() => hook.current.local.leave())
    expect(signalOf(0).aborted).toBe(true)
    expect(hook.current.local).toMatchObject({ works: [], working: false, outcome: 'cancelled' })
    await act(async () => answers[0](patch))
    expect(hook.current.state.retouch).toEqual([])
    expect(hook.current.local.step).toBeNull()
    expect(hook.current.local.failure).toBeNull()
    expect(hook.current.local.tool).toEqual({ type: 'remove' })
    act(() => hook.current.local.leave())
    expect(hook.current.local.tool).toBeNull()
  })

  it('goes on with the next one after the first was cancelled', async () => {
    const answers = held()
    const hook = open()
    act(() => {
      hook.current.local.remove(stroke)
      hook.current.local.remove({ ...stroke, points: [0.8, 0.8] })
    })
    await waitFor(() => expect(answers).toHaveLength(1))
    act(() => hook.current.local.cancelWork())
    await waitFor(() => expect(answers).toHaveLength(2))
    act(() => answers[1](patch))
    await waitFor(() => expect(hook.current.state.retouch).toEqual([patch]))
  })

  it('offers what failed once more', async () => {
    mocks.removeFromPhoto.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(patch)
    const hook = open()
    act(() => hook.current.local.remove(stroke))
    await waitFor(() => expect(hook.current.local.failure).toMatchObject({ place: { stroke } }))
    expect(hook.current.state.retouch).toEqual([])
    act(() => hook.current.local.failure?.again?.())
    expect(hook.current.local.failure).toBeNull()
    await waitFor(() => expect(hook.current.state.retouch).toEqual([patch]))
  })

  it('prepares the models when a tool is opened, and stops that with the tool', async () => {
    const hook = open()
    act(() => hook.current.local.selectTool({ type: 'remove' }))
    await waitFor(() => expect(mocks.prepareFilling).toHaveBeenCalledOnce())
    expect(mocks.prepareFinding).not.toHaveBeenCalled()
    act(() => hook.current.local.setRemoveBy('object'))
    await waitFor(() => expect(mocks.prepareFinding).toHaveBeenCalledOnce())
    const [, signal] = mocks.prepareFinding.mock.calls[0] as [unknown, AbortSignal]
    expect(signal.aborted).toBe(false)
    act(() => hook.current.local.selectTool(null))
    expect(signal.aborted).toBe(true)
  })
})

describe('dust', () => {
  const spot = (x: number, confidence: number) => ({
    confidence,
    repair: {
      type: 'heal',
      strokes: [{ points: [x, 0.5], radius: 0.01, hardness: 0.7, opacity: 1, erase: false }],
      offset: [0, 0.1],
      opacity: 1,
      dust: true,
    },
  })
  const search = async () => {
    const hook = open()
    act(() => hook.current.local.selectTool({ type: 'dust' }))
    act(() => hook.current.local.removeDust())
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    return hook
  }
  const places = (hook: ReturnType<typeof open>) =>
    hook.current.state.retouch.map((step) => step.type !== 'patch' && step.strokes[0].points[0])

  it('is covered in one step, and can be brought back', async () => {
    mocks.findDust.mockReset().mockResolvedValue([spot(0.1, 0.9), spot(0.3, 0.7), spot(0.6, 0.3)])
    const hook = await search()
    expect(mocks.findDust).toHaveBeenCalledWith('a', expect.any(AbortSignal))
    expect(places(hook)).toEqual([0.1, 0.3])
    act(() => hook.current.local.restoreDust())
    expect(places(hook)).toEqual([])
  })

  it('does not come back after a spot was deleted', async () => {
    mocks.findDust.mockReset().mockResolvedValue([spot(0.1, 0.9), spot(0.3, 0.7), spot(0.6, 0.3)])
    const hook = await search()
    act(() => hook.current.local.removeStep(0))
    expect(places(hook)).toEqual([0.3])
    act(() => hook.current.slide(hook.current.local.changeSensitivity(1)))
    expect(places(hook)).toEqual([0.3, 0.6])
  })

  it('can be painted over spot by spot, without marks that are in the way', async () => {
    const hook = open()
    const paint = async (x: number) => {
      const stroke = { points: [x, 0.5], radius: 0.01, hardness: 0.5, opacity: 1, erase: false }
      act(() => hook.current.local.addRepair('heal', stroke))
      await waitFor(() => expect(hook.current.local.working).toBe(false))
    }
    act(() => hook.current.local.selectTool({ type: 'dust' }))
    await paint(0.2)
    await paint(0.25)
    expect(places(hook)).toEqual([0.2, 0.25])
    expect(hook.current.local.step).toBeNull()
    act(() => hook.current.local.selectTool({ type: 'heal' }))
    await paint(0.7)
    expect(hook.current.local.step).toBe(2)
  })

  it('says so if the server cannot search', async () => {
    mocks.findDust.mockReset().mockRejectedValue(new Error('offline'))
    const hook = await search()
    expect(hook.current.local.failure?.message).toMatch(/^Removing dust did not work/)
    expect(hook.current.local.dust).toBeNull()
  })
})
