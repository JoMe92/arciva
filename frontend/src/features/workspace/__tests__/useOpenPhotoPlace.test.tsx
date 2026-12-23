import { useRef, useState } from 'react'
import { renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useOpenPhotoPlace } from '../useOpenPhotoPlace'

const photos = (...ids: number[]) => ids.map((id) => ({ id: String(id) }))

function open(first: number, ids: number[]) {
  const view = renderHook(
    ({ list }) => {
      const [current, setCurrent] = useState(first)
      const openIdRef = useRef<string | null>(null)
      useOpenPhotoPlace(list, current, setCurrent, openIdRef)
      return list[current]?.id
    },
    { initialProps: { list: photos(...ids) } }
  )
  return (...next: number[]) => {
    view.rerender({ list: photos(...next) })
    return view.result.current
  }
}

it('keeps the photo open in a list that is shorter than its old place', () => {
  const show = open(5, [0, 1, 2, 3, 4, 5, 6])
  expect(show(1, 5, 6)).toBe('5')
  expect(show()).toBeUndefined()
  expect(show(6, 4, 3, 5)).toBe('5')
})

it('opens the photo at its place if it is gone', () => {
  const show = open(2, [0, 1, 2, 3])
  expect(show(0, 1, 3)).toBe('3')
  expect(show(0, 1)).toBe('1')
})

it('opens the first photo after a step in an empty list', () => {
  expect(open(-1, [0, 1])()).toBeUndefined()
  expect(open(-1, [])(3, 4)).toBe('3')
})
