import { act, renderHook, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDefaultQuickFixState, type QuickFixState } from '../../quickFixState'
import type { Patch, Stroke } from '../types'
import { useLocalEdits } from '../useLocalEdits'

const mocks = vi.hoisted(() => ({
  findObject: vi.fn(),
  removeFromPhoto: vi.fn(),
  exactMask: vi.fn(),
  storeEditImage: vi.fn(),
  renderColor: vi.fn(),
}))
vi.mock('../../models/objectModels', () => ({ findObject: mocks.findObject }))
vi.mock('../../models/removal', () => ({ removeFromPhoto: mocks.removeFromPhoto }))
vi.mock('../../models/objectMask', async (original) => ({
  ...(await original<object>()),
  exactMask: mocks.exactMask,
}))
vi.mock('../../../../shared/api/editImages', () => ({ storeEditImage: mocks.storeEditImage }))
vi.mock('../../../../shared/png', () => ({ encodePng: async () => new Blob() }))
vi.mock('../../worker/client', () => ({
  findHealSource: vi.fn(),
  renderColor: mocks.renderColor,
}))
vi.mock('../photoPixels', () => ({
  colorAt: vi.fn(),
  photoPixels: async () => ({ width: 2, height: 1 }),
}))

const source = { url: '/photo', assetId: 'a' }
const mask = (count: number) => new Uint8Array(16).map((_, at) => (at < count ? 255 : 0))
const found = { scores: [0.5, 0.9, 0.7], masks: [mask(2), mask(5), mask(9)] }

const open = () =>
  renderHook(() => {
    const [state, setState] = useState<QuickFixState>(createDefaultQuickFixState)
    const local = useLocalEdits({ source, state, onChange: setState, onLive: () => undefined })
    return { state, local }
  }).result

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  let count = 0
  mocks.findObject.mockReset().mockResolvedValue(found)
  mocks.exactMask.mockReset().mockImplementation(async (answer) => answer)
  mocks.storeEditImage.mockReset().mockImplementation(async () => `image-${++count}`)
  mocks.removeFromPhoto.mockReset()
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
    act(() => hook.current.local.addLayer(null))
    await pick(hook)
    expect(hook.current.state.pointColors).toEqual([])
    expect(hook.current.state.layers[0].look.pointColors).toMatchObject([{ hue: 120 }])
  })
})

describe('objects', () => {
  it('make a layer once one is found, and can be corrected', async () => {
    const hook = open()
    act(() => hook.current.local.addLayer('image'))
    expect(hook.current.state.layers).toEqual([])
    act(() => hook.current.local.pickObject([0.5, 0.5]))
    await waitFor(() => expect(hook.current.local.working).toBe(false))
    expect(hook.current.state.layers).toHaveLength(1)
    expect(hook.current.local.layer?.mask).toMatchObject([{ type: 'image', image: 'image-1' }])
    expect(mocks.exactMask.mock.lastCall?.[0]).toBe(found.masks[1])

    act(() => hook.current.local.setErase(true))
    act(() => hook.current.local.pickObject([0.1, 0.2]))
    await waitFor(() => expect(hook.current.local.points).toHaveLength(2))
    expect(mocks.findObject.mock.lastCall?.[1]).toEqual([
      { x: 0.5, y: 0.5, keep: true },
      { x: 0.1, y: 0.2, keep: false },
    ])
    await waitFor(() => expect(hook.current.local.working).toBe(false))

    act(() => hook.current.local.resizeObject(1))
    await waitFor(() => expect(hook.current.local.canResize(1)).toBe(false))
    expect(mocks.exactMask.mock.lastCall?.[0]).toBe(found.masks[2])
    expect(hook.current.state.layers).toHaveLength(1)
    expect(hook.current.local.layer?.mask).toMatchObject([{ image: 'image-3' }])
  })

  it('make no layer if there is nothing', async () => {
    mocks.findObject.mockResolvedValue({ ...found, masks: [mask(0), mask(0), mask(0)] })
    const hook = open()
    act(() => hook.current.local.addLayer('image'))
    act(() => hook.current.local.pickObject([0.5, 0.5]))
    await waitFor(() => expect(hook.current.local.error).toMatch(/Nothing was found/))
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
    expect(mocks.removeFromPhoto.mock.lastCall?.[3]).toBe(2)
  })

  it('says what the server lacks', async () => {
    const reason = Object.assign(new Error('The model could not be loaded.'), { status: 503 })
    mocks.removeFromPhoto.mockRejectedValue(reason)
    const hook = open()
    act(() => hook.current.local.remove(stroke))
    await waitFor(() => expect(hook.current.local.error).toBe(reason.message))
    expect(hook.current.state.retouch).toEqual([])
  })
})
