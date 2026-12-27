import { describe, expect, it } from 'vitest'
import { isEmpty, isInside, turned, withObject } from '../objectPlaces'

const size = { width: 3, height: 2 }
const mask = Uint8Array.from([255, 0, 0, 0, 0, 100])

describe('places of an object', () => {
  it('are inside or outside of it, also at the edge of the photo', () => {
    expect(isInside(mask, size, [0, 0])).toBe(true)
    expect(isInside(mask, size, [0.5, 0])).toBe(false)
    expect(isInside(mask, size, [1, 1])).toBe(false)
  })

  it('come to it and leave it with their soft edge', () => {
    const found = Uint8Array.from([155, 0, 0, 0, 0, 200])
    expect([...withObject(mask, found, true)]).toEqual([255, 0, 0, 0, 0, 200])
    expect([...withObject(mask, found, false)]).toEqual([100, 0, 0, 0, 0, 55])
    expect(withObject(null, found, true)).toBe(found)
  })

  it('leave nothing', () => {
    expect(isEmpty(new Uint8Array(10000))).toBe(true)
    expect(isEmpty(mask)).toBe(false)
  })

  it('turn with the photo', () => {
    // 1 2 3        4 1
    // 4 5 6   ->   5 2
    //              6 3
    const numbers = Uint8Array.from([1, 2, 3, 4, 5, 6])
    expect(turned(numbers, size, 1)).toEqual({
      mask: Uint8Array.from([4, 1, 5, 2, 6, 3]),
      width: 2,
      height: 3,
    })
    const back = turned(turned(numbers, size, 1).mask, { width: 2, height: 3 }, -1)
    expect(back).toEqual({ mask: numbers, ...size })
    expect([...turned(numbers, size, 2).mask]).toEqual([6, 5, 4, 3, 2, 1])
  })
})
