import { expect, it } from 'vitest'
import { selectedInOrder } from './selectedInOrder'

it('looks up a few selected photos without reading the whole list', () => {
  let reads = 0
  const items = Array.from({ length: 5000 }, (_, i) => ({
    get id() {
      reads++
      return String(i)
    },
  }))
  const positions = new Map(items.map((item, index) => [item.id, index]))
  reads = 0
  const selected = new Set(['4999', 'gone', '0', '2000'])
  const result = selectedInOrder(items, positions, selected)
  expect(reads).toBeLessThanOrEqual(selected.size)
  expect(result).toEqual([items[0], items[2000], items[4999]])
})

it('preserves the grid order for a large selection after filtering', () => {
  const items = [{ id: 'b' }, { id: 'c' }, { id: 'a' }]
  const positions = new Map(items.map((item, index) => [item.id, index]))
  expect(selectedInOrder(items, positions, new Set(['a', 'b', 'gone', 'c']))).toEqual(items)
  expect(selectedInOrder(items, positions, new Set())).toEqual([])
})
