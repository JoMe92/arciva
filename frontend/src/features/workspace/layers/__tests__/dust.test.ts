import { describe, expect, it } from 'vitest'
import { createDefaultQuickFixState } from '../../quickFixState'
import { coverDust, isDust } from '../dust'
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
