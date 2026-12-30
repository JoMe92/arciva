import { describe, expect, it } from 'vitest'
import type { CreationPage, CreationSize } from '../../../shared/api/creations'
import {
  arrange,
  FORMATS,
  formatOf,
  itemAt,
  moveItem,
  needsItemPicker,
  newDocument,
  newPhoto,
  newText,
  NORMAL_SPACING,
  resizeDocument,
  resizeItem,
  sameContent,
  SIZE_LIMITS,
  spacingOf,
  textHeight,
} from '../document'

const PAGE: CreationSize = { width: 1000, height: 1000, unit: 'px' }
const photo = (x: number, y: number, width = 200, height = 100, fill = true) =>
  newPhoto('a', { x, y, width, height }, fill)

describe('formats', () => {
  it('fit into the limits of the server, and are found again', () => {
    for (const format of FORMATS) {
      const [least, most] = SIZE_LIMITS[format.unit]
      for (const edge of [format.width, format.height]) {
        expect(edge).toBeGreaterThanOrEqual(least)
        expect(edge).toBeLessThanOrEqual(most)
      }
      expect(formatOf(format)?.id).toBe(format.id)
    }
  })
})

describe('newDocument', () => {
  it('puts the photos on as many pages as needed', () => {
    const options = { perPage: 2, fill: false, ratios: {} }
    const { pages } = newDocument(['a', 'b', 'c'], PAGE, options)
    expect(pages.map(({ items }) => items.length)).toEqual([2, 1])
    expect(pages[1].items[0]).toMatchObject({ asset_id: 'c', fill: false })
    expect(newDocument([], PAGE, options).pages).toHaveLength(1)
  })
})

describe('arrange', () => {
  it('leaves exactly the white space, and texts where they are', () => {
    const text = newText(PAGE)
    const page: CreationPage = {
      background: '#ffffff',
      items: [photo(0, 0), text, { ...photo(0, 0), asset_id: 'b' }],
    }
    const { items } = arrange(page, PAGE, { a: 0.5, b: 0.5 }, { border: 0.1, gap: 0.04 })
    // Two upright photos side by side.
    expect(items[0]).toMatchObject({ x: 100, y: 100, width: 380, height: 800 })
    expect(items[1]).toEqual(text)
    expect(items[2]).toMatchObject({ x: 520, y: 100, width: 380, height: 800 })
    // The sliders begin with this space when the draft is opened again.
    expect(spacingOf({ ...page, items }, PAGE)).toEqual({ border: 0.1, gap: 0.04 })
    expect(spacingOf({ ...page, items: [photo(300, 20)] }, PAGE)).toEqual(NORMAL_SPACING)
  })
})

describe('choosing items in a draft preview', () => {
  it('only adds the picker below 44 px of visible width or height or for a covered centre', () => {
    const first = photo(0, 0)
    const second = photo(200, 0)
    expect(needsItemPicker([first, second], PAGE, 440)).toBe(false)
    expect(needsItemPicker([first, second], PAGE, 439)).toBe(true)
    expect(needsItemPicker([photo(960, 0)], PAGE, 1000)).toBe(true)
    expect(needsItemPicker([photo(0, -70)], PAGE, 1000)).toBe(true)
    expect(needsItemPicker([first, photo(99, 0)], PAGE, 1000)).toBe(true)
    expect(needsItemPicker([first, photo(120, 0)], PAGE, 1000)).toBe(false)
    expect(needsItemPicker([], PAGE, 100)).toBe(false)
  })
})

describe('moveItem', () => {
  it('meets the lines of the page and of the other items', () => {
    const other = photo(600, 700)
    const near = moveItem(photo(0, 0), { x: 396, y: 703 }, PAGE, [other], 6)
    expect(near.item).toMatchObject({ x: 400, y: 700 })
    expect(near.guides).toEqual({ x: 500, y: 700 })
    const free = moveItem(photo(0, 0), { x: 396, y: 703 }, PAGE, [other], 0)
    expect(free.item).toMatchObject({ x: 396, y: 703 })
    expect(free.guides).toEqual({})
  })

  it('rounds to tenths of a millimetre, and lets items leave the page', () => {
    const paper: CreationSize = { width: 100, height: 150, unit: 'mm' }
    const { item } = moveItem(photo(0, 0), { x: -20.123, y: 3.456 }, paper)
    expect(item).toMatchObject({ x: -20.1, y: 3.5 })
  })
})

describe('resizeItem', () => {
  it('keeps the opposite corner', () => {
    const corner = { right: false, bottom: false }
    const { item } = resizeItem(photo(100, 100), corner, { x: 50, y: -20 }, PAGE)
    expect(item).toMatchObject({ x: 150, y: 80, width: 150, height: 120 })
    const none = resizeItem(photo(100, 100), corner, { x: 5000, y: 5000 }, PAGE).item
    expect(none).toMatchObject({ x: 280, y: 180, width: 20, height: 20 })
  })

  it('keeps the proportions of whole photos and of texts', () => {
    const corner = { right: true, bottom: true }
    const whole = resizeItem(photo(0, 0, 200, 100, false), corner, { x: 200, y: 0 }, PAGE).item
    expect(whole).toMatchObject({ width: 400, height: 200 })
    const text = { ...newText(PAGE), text: 'a\nb', size: 40, height: 100, width: 400 }
    const larger = resizeItem(text, corner, { x: 400, y: 0 }, PAGE).item
    expect(larger).toMatchObject({ size: 80, width: 800, height: 200 })
    expect(larger.height).toBe(textHeight(larger))
  })
})

describe('resizeDocument', () => {
  it('keeps everything together in the middle', () => {
    const document = {
      version: 1 as const,
      size: PAGE,
      pages: [{ background: '#ffffff', items: [photo(0, 0, 1000, 1000)] }],
    }
    const { size, pages } = resizeDocument(document, { width: 500, height: 800, unit: 'px' })
    expect(size).toEqual({ width: 500, height: 800, unit: 'px' })
    expect(pages[0].items[0]).toMatchObject({ x: 0, y: 150, width: 500, height: 500 })
  })
})

it('itemAt finds the topmost item', () => {
  const items = [photo(0, 0, 500, 500), photo(100, 100)]
  expect(itemAt(items, 150, 150)).toBe(1)
  expect(itemAt(items, 10, 10)).toBe(0)
  expect(itemAt(items, 900, 900)).toBe(-1)
})

it('sameContent ignores the order of fields and what is not set', () => {
  expect(sameContent({ a: 1, b: [{ c: 2 }] }, { b: [{ c: 2 }], a: 1 })).toBe(true)
  // The server names everything that is not set.
  expect(sameContent({ a: 1 }, { a: 1, b: null })).toBe(true)
  expect(sameContent({ a: 1 }, { a: 1, b: 2 })).toBe(false)
  expect(sameContent([1, 2], [2, 1])).toBe(false)
})
