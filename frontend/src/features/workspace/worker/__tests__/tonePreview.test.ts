import { afterEach, expect, it, vi } from 'vitest'
import { separateChannels, TonePreview } from '../tonePreview'

afterEach(() => vi.restoreAllMocks())

it('only accelerates changes that act on each channel independently', () => {
  expect(separateChannels({ exposure: { exposure: 1 }, color: { tint: 0.1 } })).toBe(true)
  expect(separateChannels({ color: { vibrance: 0.2 } })).toBe(false)
  expect(separateChannels({ crop: { rotation: 1 } })).toBe(false)
  expect(separateChannels({ layers: [] })).toBe(false)
})

it.each(['fast', 'slow', 'wrong', 'lost'])(
  'checks the %s GPU against the actual renderer',
  async (kind) => {
    let time = 0
    vi.spyOn(performance, 'now').mockImplementation(() => time)
    const original = new Uint8Array([33, 56, 85, 255])
    const draw = vi.fn((pixels: Uint8Array) => {
      time += kind === 'slow' ? 30 : 5
      if (kind === 'lost') throw new Error('context lost')
      return kind === 'wrong' ? new Uint8Array(4) : pixels.slice()
    })
    const preview = new TonePreview(() => draw)
    const render = async (data: Uint8Array) => {
      time += data === original ? 20 : 1
      return data
    }
    for (let i = 0; i < 4; i++)
      expect(await preview.render(original, 1, 1, render)).toEqual(original)
    expect(draw).toHaveBeenCalledTimes(kind === 'fast' ? 3 : 1)
  }
)
