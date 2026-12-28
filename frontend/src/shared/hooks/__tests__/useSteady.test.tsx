import { renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { useSteady } from '../useSteady'

it('stays the same function, and does what the newest one does', () => {
  const { result, rerender } = renderHook(({ by }) => useSteady((n: number) => n * by), {
    initialProps: { by: 2 },
  })
  const first = result.current
  rerender({ by: 3 })
  expect(result.current).toBe(first)
  expect(first(5)).toBe(15)
})
