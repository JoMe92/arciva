import { describe, expect, it } from 'vitest'
import { besidePlace, covers as liesOn, type Box } from '../besidePlace'

const size = { width: 288, height: 64 }
const visible: Box = { left: 0, top: 0, right: 800, bottom: 600 }
const around = (x: number, y: number, radius: number): Box => ({
  left: x - radius,
  top: y - radius,
  right: x + radius,
  bottom: y + radius,
})
const covers = (at: { left: number; top: number }, place: Box) =>
  at.left < place.right &&
  at.left + size.width > place.left &&
  at.top < place.bottom &&
  at.top + size.height > place.top
const isInside = (at: { left: number; top: number }, area: Box) =>
  at.left >= area.left &&
  at.top >= area.top &&
  at.left + size.width <= area.right &&
  at.top + size.height <= area.bottom

describe('the message beside a place', () => {
  it('is below it, and in the middle of it', () => {
    expect(besidePlace(size, around(400, 300, 50), visible)).toEqual({ left: 256, top: 362 })
  })

  it('stays inside and leaves the place free, wherever that is', () => {
    for (let x = 0; x <= 800; x += 50)
      for (let y = 0; y <= 600; y += 50) {
        const place = around(x, y, 40)
        const at = besidePlace(size, place, visible)
        expect(isInside(at, visible), `${x}, ${y}`).toBe(true)
        expect(covers(at, place), `${x}, ${y}`).toBe(false)
      }
  })

  it('keeps to the visible part of a photo that is zoomed and moved', () => {
    const part = { left: 1000, top: 700, right: 1360, bottom: 940 }
    const place = around(1200, 900, 30)
    const at = besidePlace(size, place, part)
    expect(isInside(at, part)).toBe(true)
    expect(covers(at, place)).toBe(false)
    // The place itself was moved out of sight.
    expect(isInside(besidePlace(size, around(100, 100, 30), part), part)).toBe(true)
  })

  it('is at the bottom for the whole photo, and for a place that fills it', () => {
    expect(besidePlace(size, null, visible)).toEqual({ left: 256, top: 528 })
    expect(isInside(besidePlace(size, around(400, 300, 500), visible), visible)).toBe(true)
  })
})

it('says whether a message lies on the place', () => {
  const place = { left: 100, top: 100, right: 140, bottom: 140 }
  expect(liesOn({ width: 50, height: 50 }, { left: 60, top: 60 }, place)).toBe(true)
  expect(liesOn({ width: 50, height: 50 }, { left: 40, top: 40 }, place)).toBe(false)
  expect(liesOn({ width: 50, height: 50 }, { left: 60, top: 60 }, null)).toBe(false)
})
