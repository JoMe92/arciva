import { describe, expect, it } from 'vitest'
import { createDefaultQuickFixState } from '../../quickFixState'
import { avoidDust, coverDust, isDust } from '../dust'
import type { Repair, RetouchStep } from '../types'

const repair = (x: number, y: number, extra: Partial<Repair> = {}): Repair => ({
  type: 'heal',
  strokes: [{ points: [x, y], radius: 0.01, hardness: 0.7, opacity: 1, erase: false }],
  offset: [0.05, 0],
  opacity: 1,
  ...extra,
})
const spot = (x: number, y: number, confidence: number) => ({
  confidence,
  repair: repair(x, y, { dust: true }),
})
const state = (retouch: RetouchStep[]) => ({ ...createDefaultQuickFixState(), retouch })

describe('coverDust', () => {
  const spots = [spot(0.1, 0.1, 0.95), spot(0.5, 0.5, 0.6), spot(0.9, 0.9, 0.3)]

  it('covers more spots the higher the sensitivity is', () => {
    const count = (sensitivity: number) =>
      coverDust(state([]), spots, sensitivity, 1.5).retouch.length
    expect([0, 0.5, 1].map(count)).toEqual([1, 2, 3])
  })

  it('replaces the dust of the last search and keeps what the user painted', () => {
    const own = repair(0.3, 0.3)
    const { retouch } = coverDust(state([repair(0.7, 0.7, { dust: true }), own]), spots, 1, 1.5)
    expect(retouch[0]).toBe(own)
    expect(retouch.slice(1)).toEqual(spots.map((each) => each.repair))
  })

  it('leaves out what is repaired already', () => {
    const line = { ...repair(0, 0).strokes[0], points: [0.4, 0.5, 0.6, 0.5] }
    const patch: RetouchStep = {
      type: 'patch',
      image: 'a',
      rect: [0.85, 0.85, 0.1, 0.1],
      quarters: 0,
      opacity: 1,
    }
    const own = [repair(0, 0, { strokes: [line] }), patch]
    const { retouch } = coverDust(state(own), spots, 1, 1.5)
    expect(retouch.filter(isDust)).toEqual([spots[0].repair])
  })

  it('never makes more repairs than a photo can have', () => {
    const many = Array.from({ length: 600 }, (_, at) => spot(at / 600, 0.2, 0.9))
    expect(coverDust(state([repair(0.5, 0.9)]), many, 1, 1.5).retouch).toHaveLength(500)
  })
})

describe('avoidDust', () => {
  // Brighter to the right and dark at the bottom, 300 x 200.
  const data = new Uint8ClampedArray(300 * 200 * 4).map((_, at) => {
    const [x, y] = [Math.floor(at / 4) % 300, Math.floor(at / 1200)]
    return at % 4 === 3 ? 255 : y > 130 ? 10 : 100 + x / 3
  })
  const photo = { data, width: 300, height: 200 } as ImageData
  const stroke = { points: [0.5, 0.4], radius: 0.03, hardness: 0.5, opacity: 1, erase: false }

  it('keeps a source without dust', () => {
    expect(avoidDust(stroke, [0.1, 0], [spot(0.2, 0.2, 0.9)], photo)).toEqual([0.1, 0])
  })

  it('takes a clean place that looks like the surroundings instead', () => {
    const [dx, dy] = avoidDust(stroke, [0.1, 0], [spot(0.6, 0.4, 0.3), spot(0.5, 0.4, 0.9)], photo)
    expect(Math.hypot(dx - 0.1, (dy * 2) / 3)).toBeGreaterThan(0.04)
    expect(Math.hypot(dx, (dy * 2) / 3)).toBeGreaterThan(0.04)
    // In the same brightness, and not at the dark bottom.
    expect(Math.abs(dx)).toBeLessThan(0.05)
    expect(0.4 + dy).toBeLessThan(0.6)
  })

  it('never copies something thin, such as a mast', () => {
    // An even sky, with masts that are 2 pixels wide on both sides.
    const masts = [128, 129, 172, 173]
    const sky = new Uint8ClampedArray(300 * 200 * 4).map((_, at) =>
      at % 4 === 3 ? 255 : masts.includes(Math.floor(at / 4) % 300) ? 230 : 120
    )
    const image = { data: sky, width: 300, height: 200 } as ImageData
    const [dx] = avoidDust(stroke, [0.1, 0], [spot(0.6, 0.4, 0.9)], image)
    for (const mast of masts) expect(Math.abs((0.5 + dx) * 300 - mast)).toBeGreaterThan(9)
  })

  it('keeps the source if there is dust everywhere', () => {
    const everywhere = Array.from({ length: 900 }, (_, at) =>
      spot((at % 30) / 30, Math.floor(at / 30) / 30, 0.9)
    )
    expect(avoidDust(stroke, [0.1, 0], everywhere, photo)).toEqual([0.1, 0])
  })
})
