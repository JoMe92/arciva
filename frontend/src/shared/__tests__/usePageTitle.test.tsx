import { renderHook } from '@testing-library/react'
import { expect, it } from 'vitest'
import { usePageTitle } from '../hooks/usePageTitle'

it('names the tab after the page, and only as long as it is open', () => {
  const { rerender, unmount } = renderHook(({ name }) => usePageTitle(name), {
    initialProps: { name: 'Lisbon trip' },
  })
  expect(document.title).toBe('Lisbon trip · Arciva')
  rerender({ name: 'Library' })
  expect(document.title).toBe('Library · Arciva')
  unmount()
  expect(document.title).toBe('Arciva')
})
