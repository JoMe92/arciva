import { afterEach, expect, it, vi } from 'vitest'
import { findControl } from '../Pointer'

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

it('prefers the first name to the first control of the page', () => {
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  document.body.innerHTML =
    '<button aria-label="More actions"></button><button aria-label="Actions"></button>'
  expect(findControl(['Actions', 'More actions'])).toBe(document.body.lastElementChild)
  document.body.lastElementChild!.remove()
  expect(findControl(['Actions', 'More actions'])).toBe(document.body.firstElementChild)
})
